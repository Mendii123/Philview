import { describe, it, expect } from 'vitest';
import { parseChatText, parseSpans } from '@/lib/chatFormat';

// The same cases are pinned on Android by ChatFormatTest.kt.
const plain = (text: string) => [{ text, bold: false }];

describe('parseChatText', () => {
  it('keeps a one-line reply as one paragraph', () => {
    expect(parseChatText('Tierra Vista is listed at PHP 8,500,000.')).toEqual([
      { kind: 'paragraph', lines: [plain('Tierra Vista is listed at PHP 8,500,000.')] },
    ]);
  });

  it('splits paragraphs on a blank line and keeps single line breaks', () => {
    expect(parseChatText('First line\nsecond line\n\nNext paragraph')).toEqual([
      { kind: 'paragraph', lines: [plain('First line'), plain('second line')] },
      { kind: 'paragraph', lines: [plain('Next paragraph')] },
    ]);
  });

  it('reads bullet lists in all three styles', () => {
    expect(parseChatText('We have:\n- Villa Hasen\n* Tierra Vista\n• Zulueta House')).toEqual([
      { kind: 'paragraph', lines: [plain('We have:')] },
      { kind: 'bullets', items: [plain('Villa Hasen'), plain('Tierra Vista'), plain('Zulueta House')] },
    ]);
  });

  it('reads numbered lists and keeps the first number', () => {
    expect(parseChatText('1. Reserve\n2) Sign\n3. Move in')).toEqual([
      { kind: 'numbered', start: 1, items: [plain('Reserve'), plain('Sign'), plain('Move in')] },
    ]);
  });

  it('does not treat a peso amount or a negative figure as a list', () => {
    expect(parseChatText('PHP 1,234 is the fee.')[0].kind).toBe('paragraph');
    expect(parseChatText('-5% discount')[0].kind).toBe('paragraph');
  });

  it('normalises Windows line endings', () => {
    expect(parseChatText('a\r\n\r\nb')).toHaveLength(2);
  });

  it('returns no blocks for empty text', () => {
    expect(parseChatText('')).toEqual([]);
    expect(parseChatText('\n\n')).toEqual([]);
  });
});

describe('parseSpans', () => {
  it('reads **bold**', () => {
    expect(parseSpans('Price: **PHP 8,500,000** today')).toEqual([
      { text: 'Price: ', bold: false },
      { text: 'PHP 8,500,000', bold: true },
      { text: ' today', bold: false },
    ]);
  });

  it('keeps an unmatched or empty marker as literal text', () => {
    expect(parseSpans('2 ** 3')).toEqual(plain('2 ** 3'));
    expect(parseSpans('a **** b')).toEqual(plain('a **** b'));
  });

  it('never produces HTML: markup stays literal text', () => {
    expect(parseSpans('<b>hi</b>')).toEqual(plain('<b>hi</b>'));
  });
});
