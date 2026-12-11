/**
 * One bounded model call (Philip Grounded Core Plan, "Timeouts"; Phase 1 applies it to the routes'
 * existing calls, Phase 2 builds the turn runner on it).
 *
 * - An AbortSignal AND a Promise.race against the same budget: a pinned provider triggers an uncapped
 *   Hub provider-mapping fetch that receives no signal (verified in @huggingface/inference 4.13.9).
 * - `retry_on_error: false`: the SDK otherwise retries a 503 by recursion with no bound.
 * - Instead, ONE bounded retry of a 503 after a short jitter, only if MIN_MS_TO_START_CALL remains
 *   (red team: a single transient 503 should not make single-call web degraded).
 * - No call starts with less than MIN_MS_TO_START_CALL left on the turn deadline.
 */
import { HfInference } from '@huggingface/inference';
import { MIN_MS_TO_START_CALL, RETRY_503_JITTER_MS } from './config';
import { sleep, type Deadline } from './time';
import { zeroGpuModel } from './zeroGpu';

type ChatCompletionFn = HfInference['chatCompletion'];
export type ChatArgs = Parameters<ChatCompletionFn>[0];
export type ChatOutput = Awaited<ReturnType<ChatCompletionFn>>;
export interface ChatModel {
  chatCompletion(args: ChatArgs, options?: { signal?: AbortSignal; retry_on_error?: boolean }): Promise<ChatOutput>;
}

/**
 * Bench, 2026-11-01: the Space's daily GPU quota must not end Philip mid-defense, so a turn it fails
 * goes to Inference Providers before basic mode. There is no credit check: an empty account refuses
 * the call, which then fails into basic mode as it always did. A timed-out call is not retried:
 * the abort means the turn has no time left for a second model.
 */
export function withPaidBackup(primary: ChatModel, backup: ChatModel): ChatModel {
  return {
    async chatCompletion(args, options) {
      try {
        return await primary.chatCompletion(args, options);
      } catch (error) {
        if (options?.signal?.aborted) throw error;
        console.warn('[philip] ZeroGPU failed, trying the paid key:', error instanceof Error ? error.message : error);
        return backup.chatCompletion(args, options);
      }
    },
  };
}

/**
 * The model both chat routes use: the ZeroGPU Space when HF_ZEROGPU_TOKEN is set (Bench, 2026-10-14:
 * no Inference Providers credit), else Inference Providers on HUGGINGFACE_API_KEY, else null (basic mode).
 * `PHILIP_PAID_BACKUP` is set only in `apphosting.yaml`: an eval or QA run on the Space must never
 * move onto paid credit, because `spendBudget.mjs` would not count it. `philip-site-daily` caps it.
 */
export function philipChatModel(): ChatModel | null {
  const zeroGpuToken = process.env.HF_ZEROGPU_TOKEN;
  const apiKey = process.env.HUGGINGFACE_API_KEY;
  if (zeroGpuToken) {
    const space = zeroGpuModel(zeroGpuToken);
    return apiKey && process.env.PHILIP_PAID_BACKUP === 'true' ? withPaidBackup(space, new HfInference(apiKey)) : space;
  }
  return apiKey ? new HfInference(apiKey) : null;
}

export class PhilipModelTimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PhilipModelTimeoutError';
  }
}

export function isRetryable503(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const status = (error as { httpResponse?: { status?: number }; status?: number }).httpResponse?.status ?? (error as { status?: number }).status;
  if (status === 503) return true;
  const message = error instanceof Error ? error.message : '';
  return /\b503\b|service unavailable/i.test(message);
}

async function attempt(model: ChatModel, args: ChatArgs, deadline: Deadline, capMs?: number): Promise<ChatOutput> {
  if (deadline.remaining() < MIN_MS_TO_START_CALL) {
    throw new PhilipModelTimeoutError('not enough time left on the turn deadline to start a model call');
  }
  const budget = deadline.callBudget(capMs);
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new PhilipModelTimeoutError(`model call exceeded ${budget} ms`));
    }, budget);
  });
  try {
    const call = Promise.resolve(model.chatCompletion(args, { signal: controller.signal, retry_on_error: false }));
    // When the timeout wins, the aborted call rejects later with nobody awaiting it.
    call.catch(() => undefined);
    return await Promise.race([call, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function callChatModel(
  model: ChatModel,
  args: ChatArgs,
  timing: { deadline: Deadline; capMs?: number }
): Promise<ChatOutput> {
  try {
    return await attempt(model, args, timing.deadline, timing.capMs);
  } catch (error) {
    if (!isRetryable503(error)) throw error;
    const [low, high] = RETRY_503_JITTER_MS;
    await sleep(low + Math.floor(Math.random() * (high - low)));
    if (timing.deadline.remaining() < MIN_MS_TO_START_CALL) throw error;
    return attempt(model, args, timing.deadline, timing.capMs);
  }
}
