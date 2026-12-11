/**
 * Philip's model on ZeroGPU: the private Space `Eatsuki14/philview-philip` (source: spaces/philip/),
 * called with the Space owner's token, so every turn draws on that PRO account's daily GPU quota
 * instead of Inference Providers credit (Bench, 2026-10-14). Past the quota the Space errors, and
 * production then tries the paid key (`withPaidBackup()`, 2026-11-01) before the route's existing catch
 * answers in basic mode. The Space itself bills nothing while its account has no payment method.
 *
 * Shaped as a ChatModel so callChatModel()'s deadline, abort and 503 retry apply unchanged.
 * Gradio's two-step HTTP API: POST .../call/chat -> event_id, then GET .../call/chat/{id} (SSE).
 */
import type { ChatArgs, ChatModel, ChatOutput } from './model';

export const ZERO_GPU_SPACE_URL = 'https://eatsuki14-philview-philip.hf.space';
const ZERO_GPU_MODEL = 'openai/gpt-oss-120b';

class SpaceHttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = 'SpaceHttpError';
  }
}

/** The `data:` payload of the SSE `complete` event; throws on `error` or a stream with neither. */
export function parseGradioResult(sse: string): string {
  const events = sse.split(/\r?\n\r?\n/);
  for (const block of events) {
    const event = /^event:\s*(\S+)/m.exec(block)?.[1];
    const data = /^data:\s*(.*)$/m.exec(block)?.[1] ?? '';
    if (event === 'error') throw new Error(`ZeroGPU Space error: ${data || 'no detail'}`);
    if (event === 'complete') {
      const parsed: unknown = JSON.parse(data);
      if (!Array.isArray(parsed) || typeof parsed[0] !== 'string') throw new Error('ZeroGPU Space: unexpected result shape');
      return parsed[0];
    }
  }
  throw new Error('ZeroGPU Space: stream ended without a result');
}

/** The Space's JSON answer as a chat completion; a Space-side `error` (quota, OOM...) throws. */
export function toChatOutput(raw: string): ChatOutput {
  const body = JSON.parse(raw) as { content?: string; prompt_tokens?: number; completion_tokens?: number; error?: string };
  if (body.error) throw new Error(`ZeroGPU Space: ${body.error}`);
  const prompt = body.prompt_tokens ?? 0;
  const completion = body.completion_tokens ?? 0;
  return {
    id: 'zerogpu',
    created: Math.floor(Date.now() / 1000),
    model: ZERO_GPU_MODEL,
    system_fingerprint: 'zerogpu',
    choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: body.content ?? '' } }],
    usage: { prompt_tokens: prompt, completion_tokens: completion, total_tokens: prompt + completion },
  };
}

export function zeroGpuModel(token: string): ChatModel {
  return {
    async chatCompletion(args: ChatArgs, options?: { signal?: AbortSignal }) {
      const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
      const payload = JSON.stringify({
        messages: args.messages,
        max_tokens: args.max_tokens,
        temperature: args.temperature,
        top_p: args.top_p,
        // 'low', not 'medium' (2026-10-17): the Space decodes ~14 tokens/s and the reasoning tokens count,
        // so long answers at 'medium' ran past the 40 s turn deadline (2 of 30 eval turns) into basic mode.
        reasoning_effort: 'low',
      });
      const start = await fetch(`${ZERO_GPU_SPACE_URL}/gradio_api/call/chat`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ data: [payload] }),
        signal: options?.signal,
      });
      if (!start.ok) throw new SpaceHttpError(start.status, `ZeroGPU Space answered ${start.status}`);
      const { event_id: eventId } = (await start.json()) as { event_id?: string };
      if (!eventId) throw new Error('ZeroGPU Space: no event_id');
      const result = await fetch(`${ZERO_GPU_SPACE_URL}/gradio_api/call/chat/${eventId}`, { headers, signal: options?.signal });
      if (!result.ok) throw new SpaceHttpError(result.status, `ZeroGPU Space answered ${result.status}`);
      return toChatOutput(parseGradioResult(await result.text()));
    },
  };
}
