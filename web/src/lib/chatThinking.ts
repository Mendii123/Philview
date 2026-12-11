/**
 * What Philip's bubble says while a reply is on its way (Bench, 2026-10-31: "shows that its not
 * lagging"). A model reply takes 8-25 s, so the wording moves on with the clock and the seconds count
 * up, and the customer can see it is still working.
 *
 * shortcut: the steps are timed, not reported by the server, because one opaque model call is nearly all
 * of a turn. Real stages would need a streamed response on both routes; do that if the model is ever
 * streamed.
 *
 * MIRRORED ON ANDROID (util/ChatThinking.kt): same steps, same times, pinned by a test on each side.
 */
export const CHAT_THINKING_STEPS: ReadonlyArray<{ fromMs: number; label: string }> = [
  { fromMs: 0, label: 'Philip is reading your message...' },
  { fromMs: 2_000, label: 'Checking our listings and your records...' },
  { fromMs: 6_000, label: 'Philip is working out your answer...' },
  { fromMs: 20_000, label: 'Still working on it. Thanks for waiting...' },
  { fromMs: 32_000, label: 'This one is taking longer than usual...' },
];

/** The seconds are left out at first: an instant answer should not flash a counter. */
export function chatThinkingLabel(elapsedMs: number): string {
  const step = [...CHAT_THINKING_STEPS].reverse().find((s) => elapsedMs >= s.fromMs) ?? CHAT_THINKING_STEPS[0];
  const seconds = Math.floor(elapsedMs / 1000);
  return seconds >= 2 ? `${step.label} ${seconds}s` : step.label;
}
