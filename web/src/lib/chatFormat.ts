/**
 * Philip's reply text -> display blocks, for the web widget (`ChatMessageText`) and mirrored by
 * Android's `util/ChatFormat.kt` (no build-time link; the two test files pin the same cases).
 *
 * Deliberately a tiny subset, never HTML: paragraphs (split on a blank line), single line breaks
 * kept, bullet lists ("- ", "* ", "• "), numbered lists ("1. " / "1) "), and **bold**. Anything else
 * is shown as the literal text, so a reply can never inject markup.
 */
export type ChatSpan = { text: string; bold: boolean };
export type ChatBlock =
  | { kind: 'paragraph'; lines: ChatSpan[][] }
  | { kind: 'bullets'; items: ChatSpan[][] }
  | { kind: 'numbered'; items: ChatSpan[][]; start: number };

const BULLET_RE = /^\s*(?:[-*•])\s+(.*)$/;
const NUMBER_RE = /^\s*(\d{1,3})[.)]\s+(.*)$/;

/** `**bold**` spans; an unmatched `**` is kept as literal text. */
export function parseSpans(line: string): ChatSpan[] {
  const spans: ChatSpan[] = [];
  let rest = line;
  while (rest.length > 0) {
    const open = rest.indexOf('**');
    const close = open === -1 ? -1 : rest.indexOf('**', open + 2);
    if (open === -1 || close === -1 || close === open + 2) {
      spans.push({ text: rest, bold: false });
      break;
    }
    if (open > 0) spans.push({ text: rest.slice(0, open), bold: false });
    spans.push({ text: rest.slice(open + 2, close), bold: true });
    rest = rest.slice(close + 2);
  }
  return spans.length > 0 ? spans : [{ text: '', bold: false }];
}

export function parseChatText(text: string): ChatBlock[] {
  const blocks: ChatBlock[] = [];
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  let current: ChatBlock | null = null;

  const flush = () => {
    if (current) blocks.push(current);
    current = null;
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    if (line.trim() === '') {
      flush();
      continue;
    }
    const bullet = BULLET_RE.exec(line);
    const numbered = bullet ? null : NUMBER_RE.exec(line);
    if (bullet) {
      if (current?.kind !== 'bullets') {
        flush();
        current = { kind: 'bullets', items: [] };
      }
      current.items.push(parseSpans(bullet[1]));
    } else if (numbered) {
      if (current?.kind !== 'numbered') {
        flush();
        current = { kind: 'numbered', items: [], start: Number(numbered[1]) };
      }
      current.items.push(parseSpans(numbered[2]));
    } else {
      if (current?.kind !== 'paragraph') {
        flush();
        current = { kind: 'paragraph', lines: [] };
      }
      current.lines.push(parseSpans(line.trim()));
    }
  }
  flush();
  return blocks;
}
