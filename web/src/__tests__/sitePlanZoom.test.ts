import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ESTATE_LABEL_HIDE_ZOOM, showsEstateLabel } from '@/lib/sitePlanZoom';

describe('estate caption zoom rule', () => {
  it('shows the caption zoomed out and hides it once zoomed in on the estate', () => {
    expect(showsEstateLabel(14)).toBe(true);
    expect(showsEstateLabel(14.9)).toBe(true);
    expect(showsEstateLabel(15)).toBe(false);
    expect(showsEstateLabel(18)).toBe(false);
  });

  it('is the value SitePlanOverlay actually uses', () => {
    const source = readFileSync(path.resolve(__dirname, '../components/SitePlanOverlay.tsx'), 'utf8');
    expect(source).toMatch(/showsEstateLabel\(zoom\)/);
    expect(ESTATE_LABEL_HIDE_ZOOM).toBe(15);
  });
});
