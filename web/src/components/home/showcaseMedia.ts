/**
 * The homepage's captured product footage, one entry per showcase slot. Files live in
 * `public/showcase/`. `ar-place.*` is a screen recording of the Philview Android app on a real phone
 * (2026-09-28: Zulueta House placed in a room, status bar cropped off), phone-shaped so the hero's
 * phone frame shows the real app screen and the step-1 box crops it to the middle. The furniture
 * clip was recorded from the Unity editor on the emulator, the review still from the web Director
 * preview.
 *
 * A slot with no clip (`mp4`/`webm` undefined) shows its still -- never a fake. Replace a file with a
 * better phone recording by keeping its name; nothing else changes.
 */
export type ShowcaseMedia = { poster: string; mp4?: string; webm?: string; alt: string };

export const SHOWCASE_MEDIA: Record<'hero' | 'place' | 'furnish' | 'review', ShowcaseMedia> = {
  hero: {
    poster: '/showcase/ar-place.jpg',
    mp4: '/showcase/ar-place.mp4',
    webm: '/showcase/ar-place.webm',
    alt: 'A PMDI house model placed at true scale in a real room through the Philview Android app',
  },
  place: {
    poster: '/showcase/ar-place.jpg',
    mp4: '/showcase/ar-place.mp4',
    webm: '/showcase/ar-place.webm',
    alt: 'Placing a house model on the floor in augmented reality',
  },
  furnish: {
    poster: '/showcase/unity-furnish.jpg',
    mp4: '/showcase/unity-furnish.mp4',
    webm: '/showcase/unity-furnish.webm',
    alt: 'Arranging furniture on a floor in the Philview furniture editor',
  },
  review: {
    poster: '/showcase/director-review.jpg',
    alt: 'A PMDI Director reviewing a customer’s furniture layout in 3D on the web',
  },
};

export type ShowcaseKey = keyof typeof SHOWCASE_MEDIA;

/**
 * Real footage shown on a `/features` card instead of its drawing (Bench, 2026-10-03). Only where
 * captured footage exists, and only on `/features` (`detail`): the landing page's hero and
 * ArShowcase already play the same clips, so the summary variant never repeats them.
 */
const FEATURE_FOOTAGE: Partial<Record<string, readonly ShowcaseKey[]>> = {
  ar: ['place', 'furnish', 'review'],
};

export function featureFootage(featureId: string, variant: 'summary' | 'detail'): ShowcaseKey[] {
  return variant === 'detail' ? [...(FEATURE_FOOTAGE[featureId] ?? [])] : [];
}
