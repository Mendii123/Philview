// A minimal Passage builder for retrieval unit tests (no corpus, no network).
import type { Passage, PassageAuthority } from '@/lib/philip/corpus';

export function makePassage(id: string, title: string, text: string, aliases: string[], authority: PassageAuthority = 'pmdi'): Passage {
  return { id, source: 'test', title, text, aliases, authority, hash: id };
}
