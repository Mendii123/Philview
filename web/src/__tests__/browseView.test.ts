import { describe, it, expect } from 'vitest';
import { browseViewSearch, readBrowseView } from '@/lib/browseView';

describe('browse view in the URL (Q87 N3)', () => {
  it('reads map and lots, and falls back to the grid for anything else', () => {
    expect(readBrowseView('?view=map')).toBe('map');
    expect(readBrowseView('?view=lots&x=1')).toBe('lots');
    expect(readBrowseView('')).toBe('grid');
    expect(readBrowseView('?view=<script>')).toBe('grid');
  });

  it('writes no parameter for the grid and round-trips the others', () => {
    expect(browseViewSearch('grid')).toBe('');
    expect(readBrowseView(browseViewSearch('map'))).toBe('map');
    expect(readBrowseView(browseViewSearch('lots'))).toBe('lots');
  });
});
