import { describe, it, expect } from 'vitest';
import { applyPhilipGuards, guardPhotoIdentity } from '@/lib/philip/guards';
import { validatePhotoMatch } from '@/lib/philip/facts';
import { fixtureContext, fixturePublicFacts } from './helpers/fakePhilipData';

/** Photo search v2 in Philip: the widget's result becomes a checked Fact, and G13 keeps "resembles" honest. */
const similar = {
  verdict: 'similar',
  matches: [
    { propertyId: 'fx-villa-hasen', score: 0.71 },
    { propertyId: 'fx-oakwood-quartz-mansion', score: 0.64 },
    { propertyId: 'not-a-listing', score: 0.9 },
  ],
};
const identified = { verdict: 'identified', matches: [{ propertyId: 'fx-tierra-vista', score: 0.82 }, { propertyId: 'fx-villa-hasen', score: 0.6 }] };

describe('validatePhotoMatch', () => {
  it('drops unknown ids, keeps the order by score, and re-derives the verdict with the shared bars', async () => {
    const facts = await fixturePublicFacts();
    const out = validatePhotoMatch(similar, facts.catalogue)!;
    expect(out.verdict).toBe('similar');
    expect(out.matches.map((m) => [m.property.id, m.score])).toEqual([['fx-villa-hasen', 0.71], ['fx-oakwood-quartz-mansion', 0.64]]);
  });

  it('never upgrades the verdict the client sent, and downgrades one its scores do not support', async () => {
    const facts = await fixturePublicFacts();
    expect(validatePhotoMatch({ ...identified, verdict: 'similar' }, facts.catalogue)!.verdict).toBe('similar');
    expect(validatePhotoMatch({ verdict: 'identified', matches: [{ propertyId: 'fx-villa-hasen', score: 0.66 }, { propertyId: 'fx-tierra-vista', score: 0.64 }] }, facts.catalogue)!.verdict).toBe('similar');
    expect(validatePhotoMatch({ verdict: 'identified', matches: [{ propertyId: 'nope', score: 0.9 }] }, facts.catalogue)).toEqual({ verdict: 'none', matches: [] });
  });

  it('ignores a malformed field, and anything when the catalogue could not be read', async () => {
    const facts = await fixturePublicFacts();
    for (const raw of [undefined, null, 'similar', { verdict: 'maybe', matches: [] }, { verdict: 'similar' }]) {
      expect(validatePhotoMatch(raw, facts.catalogue)).toBeNull();
    }
    expect(validatePhotoMatch(similar, { state: 'unavailable' })).toBeNull();
    const junk = validatePhotoMatch({ verdict: 'similar', matches: [{ propertyId: 'fx-villa-hasen', score: 7 }, { propertyId: 'fx-villa-hasen', score: Number.NaN }] }, facts.catalogue);
    expect(junk).toEqual({ verdict: 'none', matches: [] });
  });
});

describe('the photo Fact', () => {
  it('says "resembles" below the identified bar, with a taken house as name and status only', async () => {
    const ctx = await fixtureContext('how much is it?', { photoMatch: similar });
    expect(ctx.text).toContain(
      "PHOTO SEARCH (the customer's uploaded photo, matched in code; you cannot see the photo): the photo most resembles Villa Hasen (similarity 0.71, verdict similar); runner-up Oakwood Quartz Mansion (status Sold) (0.64). Verdict similar means it is NOT confirmed"
    );
    expect(ctx.text).not.toContain('not-a-listing');
  });

  it('says "matches" only for identified', async () => {
    const ctx = await fixtureContext('how much is it?', { photoMatch: identified });
    expect(ctx.text).toContain('the photo matches Tierra Vista (similarity 0.82, verdict identified); runner-up Villa Hasen (0.60).');
  });

  it('is absent without a photo result', async () => {
    const ctx = await fixtureContext('how much is it?');
    expect(ctx.text).not.toContain('PHOTO SEARCH');
    expect(ctx.photoMatch).toBeNull();
  });
});

describe('G13: a photo below the identified bar is never called a listing', () => {
  it('rewrites "your photo shows X" and "that is X", leaving hedged and unrelated sentences', async () => {
    const ctx = await fixtureContext('what house is this?', { photoMatch: similar });
    const caution = "Your photo isn't a confirmed match to one of our listings; it most resembles Villa Hasen.";
    expect(guardPhotoIdentity('Your photo shows Villa Hasen. It has 3 bedrooms.', ctx).reply).toBe(`${caution} It has 3 bedrooms.`);
    expect(guardPhotoIdentity("That's Villa Hasen!", ctx).reply).toBe(caution);
    expect(guardPhotoIdentity('This is definitely the Villa Hasen.', ctx).hit).toBe(true);
    for (const kept of [
      'Your photo resembles Villa Hasen.',
      'It is closest in style to Villa Hasen.',
      'It might be Villa Hasen, but I cannot confirm that.',
      'Villa Hasen is in Malolos Heights Estate.',
    ]) {
      expect(guardPhotoIdentity(kept, ctx), kept).toEqual({ reply: kept, hit: false });
    }
  });

  it('leaves an identified photo alone, and runs inside applyPhilipGuards', async () => {
    const id = await fixtureContext('what house is this?', { photoMatch: identified });
    expect(guardPhotoIdentity('Your photo shows Tierra Vista.', id).hit).toBe(false);
    const ctx = await fixtureContext('what house is this?', { photoMatch: { verdict: 'none', matches: [] } });
    const out = applyPhilipGuards({ reply: 'The picture is Villa Hasen.', actions: [], message: 'what house is this?', history: [], ctx });
    expect(out.hits).toContain('G13-photo');
    expect(out.reply).toBe("I couldn't match your photo to one of our listings.");
  });
});
