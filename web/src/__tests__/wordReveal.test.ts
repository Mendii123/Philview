import { expect, it } from 'vitest';
import { revealedText, wordEnds } from '@/lib/wordReveal';

it('reveals complete words while preserving whitespace, punctuation and Markdown', () => {
  const text = '  Hello, **Maria**!\n\n- Open properties.\n';
  const ends = wordEnds(text);
  expect(revealedText(text, ends, 0)).toBe('  Hello, ');
  expect(revealedText(text, ends, 36)).toBe('  Hello, **Maria**!\n\n');
  expect(revealedText(text, ends, 6000)).toBe(text);
  expect(revealedText(text, ends, -2)).toBe('  Hello, ');
});
it('finishes long replies within six seconds and handles blank text', () => {
  const text = 'word '.repeat(2000);
  expect(revealedText(text, wordEnds(text), 6000)).toBe(text);
  expect(revealedText(' \n', [], 0)).toBe(' \n');
});
