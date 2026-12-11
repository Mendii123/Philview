import { describe, it, expect } from 'vitest';
import { isPlainLeftClick } from '@/lib/linkClick';

const click = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };

describe('isPlainLeftClick (Q90)', () => {
  it('handles a plain primary click in the app', () => {
    expect(isPlainLeftClick(click)).toBe(true);
  });

  it('leaves new-tab, new-window, download and middle clicks to the browser', () => {
    expect(isPlainLeftClick({ ...click, ctrlKey: true })).toBe(false);
    expect(isPlainLeftClick({ ...click, metaKey: true })).toBe(false);
    expect(isPlainLeftClick({ ...click, shiftKey: true })).toBe(false);
    expect(isPlainLeftClick({ ...click, altKey: true })).toBe(false);
    expect(isPlainLeftClick({ ...click, button: 1 })).toBe(false);
  });
});
