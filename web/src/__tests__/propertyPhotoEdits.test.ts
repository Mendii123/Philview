import { describe, expect, it } from 'vitest';
import { removePropertyPhoto, propertyPhotoEdits } from '@/lib/propertyPhotoEdits';
import { HOUSE_PLACEHOLDER_IMAGE, LOT_PLACEHOLDER_IMAGE } from '@/lib/propertyImages';

describe('property photo removal', () => {
  const first = 'https://example.com/first.jpg', second = 'https://example.com/second.jpg';
  it('removes a gallery photo without changing a separate cover or the original draft', () => {
    const before = { type: 'House and Lot', image: first, images: [second] };
    expect(removePropertyPhoto(before, second)).toEqual({ image: first, images: [] });
    expect(before.images).toEqual([second]);
  });
  it('replaces a removed cover with the next gallery photo and removes duplicate references', () => {
    expect(removePropertyPhoto({ type: 'House and Lot', image: first, images: [first, second, first] }, first))
      .toEqual({ image: second, images: [second] });
  });
  it.each([['House and Lot', HOUSE_PLACEHOLDER_IMAGE], ['Lot Only', LOT_PLACEHOLDER_IMAGE]])('clears the last %s image with its correct display default', (type, image) => {
    const draft = removePropertyPhoto({ type, image: first, images: [first] }, first);
    expect(propertyPhotoEdits(draftWithType(type, draft))).toEqual({ image, images: [] });
  });
  it('keeps retained photos when adding replacements and never resurrects a removed photo', () => {
    const removed = removePropertyPhoto({ type: 'House and Lot', image: first, images: [first, second] }, first);
    expect(propertyPhotoEdits({ type: 'House and Lot', ...removed }, [second, 'https://example.com/new.jpg']))
      .toEqual({ image: second, images: [second, 'https://example.com/new.jpg'] });
  });
  it('promotes a newly added photo when the old cover was a display default', () => {
    expect(propertyPhotoEdits({ type: 'House and Lot', image: HOUSE_PLACEHOLDER_IMAGE }, [second]))
      .toEqual({ image: second, images: [second] });
  });
});
function draftWithType(type: string, draft: { image: string; images: string[] }) { return { type, ...draft }; }
