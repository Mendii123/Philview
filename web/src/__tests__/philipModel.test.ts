import { describe, it, expect, vi, afterEach } from 'vitest';
import { MIN_MS_TO_START_CALL, RETRY_503_JITTER_MS } from '@/lib/philip/config';
import { PhilipModelTimeoutError, callChatModel, isRetryable503, type ChatArgs, type ChatModel, type ChatOutput } from '@/lib/philip/model';
import { createDeadline } from '@/lib/philip/time';

// Review 2026-10-02: the time budget was the one mechanism of Philip's core with no test at all.
// Someone "simplifying" attempt() to rely on the AbortSignal alone, or looping on a 503, would have
// kept every suite green while a hung provider held a turn past the web widget's 30 s abort.

const ARGS = { model: 'm', messages: [{ role: 'user', content: 'hi' }] } as ChatArgs;
const OUTPUT = { choices: [{ message: { content: '{"reply":"ok"}' } }] } as unknown as ChatOutput;

const modelOf = (impl: (signal: AbortSignal | undefined) => Promise<ChatOutput>) => {
  const chatCompletion = vi.fn((_args: unknown, options?: { signal?: AbortSignal }) => impl(options?.signal));
  return { model: { chatCompletion } as unknown as ChatModel, chatCompletion };
};

const serviceUnavailable = () => Object.assign(new Error('Service Unavailable'), { httpResponse: { status: 503 } });

afterEach(() => {
  vi.useRealTimers();
});

describe('callChatModel (one bounded model call)', () => {
  it('passes an abort signal and switches the SDK\'s own unbounded retry off', async () => {
    const { model, chatCompletion } = modelOf(async () => OUTPUT);
    await expect(callChatModel(model, ARGS, { deadline: createDeadline(20_000) })).resolves.toBe(OUTPUT);
    const options = chatCompletion.mock.calls[0][1] as { signal?: AbortSignal; retry_on_error?: boolean };
    expect(options.signal).toBeInstanceOf(AbortSignal);
    expect(options.retry_on_error).toBe(false);
  });

  it('gives up on a call that never settles, even one that ignores the abort signal', async () => {
    vi.useFakeTimers();
    let seen: AbortSignal | undefined;
    const { model, chatCompletion } = modelOf((signal) => {
      seen = signal;
      return new Promise<ChatOutput>(() => undefined);
    });
    const result = callChatModel(model, ARGS, { deadline: createDeadline(20_000), capMs: 5_000 });
    const settled = expect(result).rejects.toBeInstanceOf(PhilipModelTimeoutError);
    await vi.advanceTimersByTimeAsync(5_001);
    await settled;
    expect(seen?.aborted).toBe(true);
    expect(chatCompletion).toHaveBeenCalledTimes(1);
  });

  it('never gives a call more than what is left on the turn deadline', async () => {
    vi.useFakeTimers();
    const { model } = modelOf(() => new Promise<ChatOutput>(() => undefined));
    const deadline = createDeadline(6_000);
    const result = callChatModel(model, ARGS, { deadline });
    const settled = expect(result).rejects.toBeInstanceOf(PhilipModelTimeoutError);
    // 6,000 ms minus the 500 ms kept back to write the response.
    await vi.advanceTimersByTimeAsync(5_501);
    await settled;
    expect(deadline.remaining()).toBeGreaterThan(0);
  });

  it('does not start a call with too little time left', async () => {
    const { model, chatCompletion } = modelOf(async () => OUTPUT);
    await expect(callChatModel(model, ARGS, { deadline: createDeadline(MIN_MS_TO_START_CALL - 1) })).rejects.toBeInstanceOf(PhilipModelTimeoutError);
    expect(chatCompletion).not.toHaveBeenCalled();
  });

  it('retries a 503 exactly once, after the jitter', async () => {
    vi.useFakeTimers();
    let calls = 0;
    const { model, chatCompletion } = modelOf(async () => {
      calls += 1;
      if (calls === 1) throw serviceUnavailable();
      return OUTPUT;
    });
    const result = callChatModel(model, ARGS, { deadline: createDeadline(20_000) });
    await vi.advanceTimersByTimeAsync(RETRY_503_JITTER_MS[1]);
    await expect(result).resolves.toBe(OUTPUT);
    expect(chatCompletion).toHaveBeenCalledTimes(2);
  });

  it('stops after the second 503 and never loops', async () => {
    vi.useFakeTimers();
    const { model, chatCompletion } = modelOf(async () => {
      throw serviceUnavailable();
    });
    const result = callChatModel(model, ARGS, { deadline: createDeadline(20_000) });
    const settled = expect(result).rejects.toThrow('Service Unavailable');
    await vi.advanceTimersByTimeAsync(RETRY_503_JITTER_MS[1] * 4);
    await settled;
    expect(chatCompletion).toHaveBeenCalledTimes(2);
  });

  it('does not retry any other error', async () => {
    const { model, chatCompletion } = modelOf(async () => {
      throw new Error('Unauthorized');
    });
    await expect(callChatModel(model, ARGS, { deadline: createDeadline(20_000) })).rejects.toThrow('Unauthorized');
    expect(chatCompletion).toHaveBeenCalledTimes(1);
  });

  it('does not retry a 503 when the deadline has no room for a second call', async () => {
    vi.useFakeTimers();
    const { model, chatCompletion } = modelOf(async () => {
      throw serviceUnavailable();
    });
    // Enough to start the first call, not enough after the jitter to start a second.
    const result = callChatModel(model, ARGS, { deadline: createDeadline(MIN_MS_TO_START_CALL + RETRY_503_JITTER_MS[0] - 1) });
    const settled = expect(result).rejects.toThrow('Service Unavailable');
    await vi.advanceTimersByTimeAsync(RETRY_503_JITTER_MS[1]);
    await settled;
    expect(chatCompletion).toHaveBeenCalledTimes(1);
  });

  it('recognises a 503 by status or by message', () => {
    expect(isRetryable503(serviceUnavailable())).toBe(true);
    expect(isRetryable503(new Error('Request failed with status 503'))).toBe(true);
    expect(isRetryable503(Object.assign(new Error('x'), { status: 503 }))).toBe(true);
    expect(isRetryable503(new Error('Unauthorized'))).toBe(false);
    expect(isRetryable503(null)).toBe(false);
  });
});
