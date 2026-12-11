import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseGradioResult, toChatOutput, zeroGpuModel, ZERO_GPU_SPACE_URL } from '@/lib/philip/zeroGpu';
import { isRetryable503, philipChatModel } from '@/lib/philip/model';

const sse = (event: string, data: string) => `event: generating\ndata: null\n\nevent: ${event}\ndata: ${data}\n\n`;

describe('parseGradioResult', () => {
  it('returns the complete event payload', () => {
    expect(parseGradioResult(sse('complete', JSON.stringify(['{"content":"hi"}'])))).toBe('{"content":"hi"}');
  });
  it('throws on an error event and on a stream with no result', () => {
    expect(() => parseGradioResult(sse('error', 'null'))).toThrow(/Space error/);
    expect(() => parseGradioResult('event: heartbeat\ndata: null\n\n')).toThrow(/without a result/);
  });
});

describe('toChatOutput', () => {
  it('maps the Space answer to a chat completion', () => {
    const out = toChatOutput('{"content":"{\\"reply\\":\\"Hello\\"}","prompt_tokens":10,"completion_tokens":5}');
    expect(out.choices[0].message.content).toBe('{"reply":"Hello"}');
    expect(out.usage.total_tokens).toBe(15);
  });
  it('throws on a Space-side error such as an exhausted quota', () => {
    expect(() => toChatOutput('{"error":"ZeroGPU quota exceeded"}')).toThrow(/quota exceeded/);
  });
});

describe('zeroGpuModel', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('posts the payload with the token, then reads the event stream', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ event_id: 'e1' })))
      .mockResolvedValueOnce(new Response(sse('complete', JSON.stringify(['{"content":"ok"}']))));
    vi.stubGlobal('fetch', fetchMock);
    const out = await zeroGpuModel('hf_test').chatCompletion({ messages: [{ role: 'user', content: 'hi' }], max_tokens: 900 });
    expect(out.choices[0].message.content).toBe('ok');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${ZERO_GPU_SPACE_URL}/gradio_api/call/chat`);
    expect(init.headers.Authorization).toBe('Bearer hf_test');
    expect(JSON.parse(JSON.parse(init.body).data[0]).max_tokens).toBe(900);
    expect(fetchMock.mock.calls[1][0]).toBe(`${ZERO_GPU_SPACE_URL}/gradio_api/call/chat/e1`);
  });

  it('a sleeping Space (503) is retryable by callChatModel', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 503 })));
    const error = await zeroGpuModel('hf_test').chatCompletion({ messages: [] }).catch((e: unknown) => e);
    expect(isRetryable503(error)).toBe(true);
  });
});

describe('philipChatModel', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('prefers the ZeroGPU Space, then Inference Providers, then none (basic mode)', () => {
    vi.stubEnv('HF_ZEROGPU_TOKEN', 'hf_zero');
    vi.stubEnv('HUGGINGFACE_API_KEY', 'hf_key');
    expect(philipChatModel()).not.toBeNull();
    vi.stubEnv('HF_ZEROGPU_TOKEN', '');
    expect(philipChatModel()).not.toBeNull();
    vi.stubEnv('HUGGINGFACE_API_KEY', '');
    expect(philipChatModel()).toBeNull();
  });
});
