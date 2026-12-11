/** Word boundaries preserve the original whitespace and Markdown, without rewriting stored text. */
export function wordEnds(text: string): number[] {
  return [...text.matchAll(/\S+\s*/gu)].map((match) => match.index! + match[0].length);
}

export function revealedText(text: string, ends: readonly number[], elapsedMs: number): string {
  if (ends.length === 0) return text;
  const step = Math.min(36, 6000 / ends.length);
  const count = Math.min(ends.length, 1 + Math.floor(Math.max(0, elapsedMs) / step));
  return text.slice(0, ends[count - 1]);
}
