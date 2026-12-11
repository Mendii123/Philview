import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import {
  PHOTO_MATCH_IDENTIFIED_MARGIN,
  PHOTO_MATCH_IDENTIFIED_MIN,
  PHOTO_MATCH_MODEL,
  PHOTO_MATCH_SIMILAR_MIN,
  photoMatchReply,
  photoVerdict,
  scoreListings,
} from '@/lib/photoMatch';
import { TAKEN_LISTING_NOTICE } from '@/lib/listingAccess';

describe('photo search v2 bars', () => {
  it('are the eval-derived starting values', () => {
    expect([PHOTO_MATCH_IDENTIFIED_MIN, PHOTO_MATCH_IDENTIFIED_MARGIN, PHOTO_MATCH_SIMILAR_MIN]).toEqual([0.65, 0.05, 0.5]);
    expect(PHOTO_MATCH_MODEL).toBe('dinov2-small-cls@v1');
  });

  it('identifies only above the bar AND with the margin over the runner-up', () => {
    expect(photoVerdict([0.71, 0.6])).toBe('identified');
    expect(photoVerdict([0.65, 0.6])).toBe('identified');
    expect(photoVerdict([0.71])).toBe('identified');
    expect(photoVerdict([0.71, 0.68])).toBe('similar'); // margin 0.03
    expect(photoVerdict([0.64, 0.4])).toBe('similar');
    expect(photoVerdict([0.5, 0.49])).toBe('similar');
    expect(photoVerdict([0.499])).toBe('none');
    expect(photoVerdict([])).toBe('none');
  });
});

describe('scoreListings', () => {
  const unit = (v: number[]) => v.map((x) => x / Math.hypot(...v));
  it('takes the best image of each listing against the best query view, best listing first', () => {
    const views = [unit([1, 0, 0]), unit([0, 1, 0])];
    const scored = scoreListings(views, [
      { propertyId: 'a', vectors: [unit([0, 0, 1]), unit([1, 1, 0])] },
      { propertyId: 'b', vectors: [unit([0, 1, 0])] },
      { propertyId: 'c', vectors: [] },
      { propertyId: 'd', vectors: [[1, 2]] }, // wrong dimension: never scored
    ]);
    expect(scored.map((s) => s.propertyId)).toEqual(['b', 'a']);
    expect(scored[0].score).toBeCloseTo(1);
    expect(scored[1].score).toBeCloseTo(Math.SQRT1_2);
  });
});

describe('photoMatchReply', () => {
  const house = { propertyId: 'v', name: 'Villa Hasen', score: 0.8, restricted: false, location: 'Malolos' };
  it('says "This looks like" only for identified', () => {
    expect(photoMatchReply('identified', [house])).toBe('This looks like **Villa Hasen** in Malolos. Would you like to view it?');
    const similar = photoMatchReply('similar', [house, { ...house, name: 'Le Top House', status: 'Sold', restricted: true }]);
    expect(similar).toBe("I couldn't match that photo to one of our listings. Closest in style: Villa Hasen, Le Top House (Sold).");
    expect(similar).not.toMatch(/looks like/);
    expect(photoMatchReply('none', [])).toMatch(/^I couldn't match that to our listings/);
  });

  it('gives a taken house name and notice only', () => {
    const reply = photoMatchReply('identified', [{ ...house, restricted: true, status: 'Reserved', location: undefined }]);
    expect(reply).toBe(`This looks like **Villa Hasen**. ${TAKEN_LISTING_NOTICE}`);
  });
});

describe('seed-embeddings-v2.js', () => {
  const require = createRequire(import.meta.url);
  const script = require(join(process.cwd(), 'scripts', 'seed-embeddings-v2.js')) as {
    listingImageUrls: (data: Record<string, unknown>) => string[];
  };
  const source = readFileSync(join(process.cwd(), 'scripts', 'seed-embeddings-v2.js'), 'utf8');

  it('embeds the primary and every gallery image once, skipping stock placeholders', () => {
    expect(script.listingImageUrls({
      image: 'gs://bucket/properties/x/image.png',
      images: ['https://cdn/x/1.jpg', 'https://firebasestorage.googleapis.com/v0/b/bucket/o/properties%2Fx%2Fimage.png?alt=media', 'https://images.unsplash.com/p.jpg', 7],
    })).toEqual([
      'https://firebasestorage.googleapis.com/v0/b/bucket/o/properties%2Fx%2Fimage.png?alt=media',
      'https://cdn/x/1.jpg',
    ]);
  });

  it('is a dry run unless --apply, writes only propertyEmbeddings, and never touches imageEmbedding', () => {
    expect(source).toMatch(/const apply = process\.argv\.includes\("--apply"\)/);
    expect(source).toMatch(/if \(apply\) \{\s*await db\.collection\("propertyEmbeddings"\)/);
    expect(source).not.toMatch(/imageEmbedding:/);
    expect(source).toContain(`const MODEL = "${PHOTO_MATCH_MODEL}"`);
  });
});

describe('photo upload shrinking', () => {
  it('fits the longest side to 1600 px, never enlarging', async () => {
    const { fitWithin } = await import('@/lib/photoUpload');
    expect(fitWithin(4032, 3024)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3024, 4032)).toEqual({ width: 1200, height: 1600 });
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });
});
