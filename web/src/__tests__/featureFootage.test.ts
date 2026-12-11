import { describe, it, expect } from 'vitest';
import { featureFootage, SHOWCASE_MEDIA } from '@/components/home/showcaseMedia';

// Bench, 2026-10-03: "have visuals in the introductory features including the AR and Unity
// placement ... like the one in the unsigned home page in web".
describe('feature footage on /features', () => {
  it('the AR card on /features shows the phone placement, the furniture editor and the Director review', () => {
    expect(featureFootage('ar', 'detail')).toEqual(['place', 'furnish', 'review']);
    for (const key of featureFootage('ar', 'detail')) expect(SHOWCASE_MEDIA[key].poster).toMatch(/^\/showcase\//);
  });

  it('never on the landing page (summary variant): its hero already plays this footage', () => {
    expect(featureFootage('ar', 'summary')).toEqual([]);
  });

  it('features without real footage keep their drawing', () => {
    expect(featureFootage('philip', 'detail')).toEqual([]);
    expect(featureFootage('site-plan', 'detail')).toEqual([]);
  });
});
