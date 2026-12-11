import { afterEach, describe, it, expect, vi } from 'vitest';
import { philipChatModel, withPaidBackup, type ChatArgs, type ChatModel, type ChatOutput } from '@/lib/philip/model';

const args = { messages: [] } as unknown as ChatArgs;
const answer = { id: 'paid' } as unknown as ChatOutput;
const model = (chatCompletion: ChatModel['chatCompletion']): ChatModel => ({ chatCompletion });

describe('the paid key behind the ZeroGPU Space', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('never touches the paid key while the Space answers', async () => {
    const paid = vi.fn();
    const out = await withPaidBackup(model(async () => ({ id: 'space' }) as unknown as ChatOutput), model(paid)).chatCompletion(args);
    expect(out.id).toBe('space');
    expect(paid).not.toHaveBeenCalled();
  });

  it('answers from the paid key when the Space fails, as it does past the quota', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const paid = vi.fn().mockResolvedValue(answer);
    const out = await withPaidBackup(
      model(async () => {
        throw new Error('ZeroGPU Space: You have exceeded your GPU quota');
      }),
      model(paid),
    ).chatCompletion(args);
    expect(out).toBe(answer);
    expect(paid).toHaveBeenCalledTimes(1);
  });

  it('gives up when the turn has timed out: no time is left for a second model', async () => {
    const paid = vi.fn();
    const controller = new AbortController();
    controller.abort();
    await expect(
      withPaidBackup(
        model(async () => {
          throw new Error('aborted');
        }),
        model(paid),
      ).chatCompletion(args, { signal: controller.signal }),
    ).rejects.toThrow('aborted');
    expect(paid).not.toHaveBeenCalled();
  });

  it('lets an empty paid account fail, so the route answers in basic mode', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const refused = withPaidBackup(
      model(async () => {
        throw new Error('quota');
      }),
      model(async () => {
        throw new Error('402 exceeded your monthly included credits');
      }),
    );
    await expect(refused.chatCompletion(args)).rejects.toThrow('402');
  });

  it('stays off without PHILIP_PAID_BACKUP, so an eval on the Space cannot reach paid credit', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubEnv('HF_ZEROGPU_TOKEN', 'token');
    vi.stubEnv('HUGGINGFACE_API_KEY', 'key');
    vi.stubEnv('PHILIP_PAID_BACKUP', '');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('space down')));
    await expect(philipChatModel()!.chatCompletion(args)).rejects.toThrow('space down');
    vi.unstubAllGlobals();
  });
});
