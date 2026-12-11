/**
 * Photo search v2 (Bench, 2026-11-09: "Rebuild + measure"). Pure: shared by `/api/image-search`, the
 * chat widget and Philip's Facts, so the bars live in ONE place.
 *
 * The Space's `/embed/v2` returns three L2-normalised DINOv2-small views of the query (full, centre 70 %,
 * centre 50 %); `propertyEmbeddings/{propertyId}` holds one vector per listing image. A listing's score
 * is the best cosine of any query view against any of its images.
 *
 * The bars are STARTING values from the synthetic eval (Philview Vision Eval 2026-11-09), read
 * off the whole set, so not held-out-validated: re-calibrate on real photos before trusting them.
 * Whole set: 0/127 false accepts, 88 % identified, 0/27 non-houses above the similar bar.
 */
import { TAKEN_LISTING_NOTICE } from './listingAccess';

export const PHOTO_MATCH_MODEL = 'dinov2-small-cls@v1';
export const PHOTO_MATCH_DIM = 384;
/** "This is X": the top listing scores at least this AND beats the runner-up by the margin. */
export const PHOTO_MATCH_IDENTIFIED_MIN = 0.65;
export const PHOTO_MATCH_IDENTIFIED_MARGIN = 0.05;
/** "Closest in style": a house-like photo that is not confirmed as a listing. */
export const PHOTO_MATCH_SIMILAR_MIN = 0.5;
export const PHOTO_MATCH_TOP = 3;

export type PhotoVerdict = 'identified' | 'similar' | 'none';

/** The result the widget carries into the next chat turns (`photoMatch` on /api/chat and /api/mobile-agent). */
export interface PhotoMatchTurn {
  verdict: PhotoVerdict;
  matches: Array<{ propertyId: string; score: number }>;
}

/** The verdict for listing scores sorted best first. */
export function photoVerdict(sortedScores: readonly number[]): PhotoVerdict {
  const top = sortedScores[0];
  if (top === undefined || !Number.isFinite(top)) return 'none';
  const second = sortedScores[1] ?? -1;
  if (top >= PHOTO_MATCH_IDENTIFIED_MIN && top - second >= PHOTO_MATCH_IDENTIFIED_MARGIN) return 'identified';
  return top >= PHOTO_MATCH_SIMILAR_MIN ? 'similar' : 'none';
}

function cosine(a: readonly number[], b: readonly number[]): number {
  if (a.length === 0 || a.length !== b.length) return -1;
  let dot = 0, magA = 0, magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  return denom === 0 ? -1 : dot / denom;
}

/** Every listing with at least one usable vector, best first: max over its images of max over the query views. */
export function scoreListings(
  views: readonly (readonly number[])[],
  listings: ReadonlyArray<{ propertyId: string; vectors: readonly (readonly number[])[] }>,
): Array<{ propertyId: string; score: number }> {
  return listings
    .map(({ propertyId, vectors }) => ({
      propertyId,
      score: Math.max(-1, ...vectors.flatMap((ref) => views.map((view) => cosine(view, ref)))),
    }))
    .filter((s) => s.score > -1)
    .sort((a, b) => b.score - a.score);
}

export interface PhotoMatchListing {
  propertyId: string;
  name: string;
  score: number;
  status?: string;
  /** Not Available: name and status only (one buyer per house, `isListingRestricted`). */
  restricted: boolean;
  location?: string;
}

/** The customer-facing sentence for a photo result, composed in code (the model never sees the photo). */
export function photoMatchReply(verdict: PhotoVerdict, matches: readonly PhotoMatchListing[]): string {
  const top = matches[0];
  if (verdict === 'identified' && top) {
    if (top.restricted) return `This looks like **${top.name}**. ${TAKEN_LISTING_NOTICE}`;
    return `This looks like **${top.name}**${top.location ? ` in ${top.location}` : ''}. Would you like to view it?`;
  }
  if (verdict === 'similar' && top) {
    const names = matches.map((m) => (m.restricted && m.status ? `${m.name} (${m.status})` : m.name));
    return `I couldn't match that photo to one of our listings. Closest in style: ${names.join(', ')}.`;
  }
  return "I couldn't match that to our listings. You can browse all our properties below.";
}
