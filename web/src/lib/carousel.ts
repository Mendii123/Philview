/**
 * The pure half of the homepage's rotating AR showcase (`home/ArShowcase.tsx`), extracted so it can
 * be unit-tested under `environment: 'node'` -- the same reason `appointmentTime.ts` lives in lib.
 *
 * The carousel loops forever in ONE direction: "next" always slides right to left, including from
 * the last slide back to the first. That is done without cloning slides: every slide sits at an
 * offset from the active one (0 = centre, +1 = waiting on the right, -1 = just left, on the left).
 */

/** `index` wrapped into `0..count-1`, in either direction. */
export function wrapIndex(index: number, count: number): number {
  return ((index % count) + count) % count;
}

/** Where slide `index` sits relative to `active`: 0 on screen, positive to the right, negative to the left. */
export function slideOffset(index: number, active: number, count: number): number {
  const d = wrapIndex(index - active, count);
  return d > count / 2 ? d - count : d;
}

/**
 * The step a finished drag asks for: +1 (next) for a leftward swipe, -1 (previous) for a rightward
 * one, 0 for a short drag or a mostly vertical one, which is the visitor scrolling the page.
 */
export function swipeStep(dx: number, dy: number, threshold = 50): -1 | 0 | 1 {
  if (Math.abs(dx) < threshold || Math.abs(dy) > Math.abs(dx)) return 0;
  return dx < 0 ? 1 : -1;
}
