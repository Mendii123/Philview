import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  CHAT_RETENTION_DAYS,
  CHAT_RETENTION_MS,
  CHAT_STORED_MESSAGES_MAX,
  chatExpiryMs,
  isStoredChatMessage,
  pruneChatMessages,
} from '@/lib/chatRetention';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-10-01T00:00:00.000Z');
const at = (msAgo: number, id = String(msAgo)) => ({ id, text: id, isBot: false, timestamp: new Date(NOW - msAgo).toISOString() });

describe('Philip history retention (QA #21) — the same literals are pinned in Android ChatRetentionTest', () => {
  it('keeps 90 days and at most 100 messages', () => {
    expect(CHAT_RETENTION_DAYS).toBe(90);
    expect(CHAT_RETENTION_MS).toBe(90 * DAY);
    expect(CHAT_STORED_MESSAGES_MAX).toBe(100);
  });

  it('drops messages older than 90 days and keeps the rest in order', () => {
    const kept = pruneChatMessages([at(91 * DAY, 'old'), at(89 * DAY, 'a'), at(DAY, 'b'), at(0, 'c')], NOW);
    expect(kept.map((m) => m.id)).toEqual(['a', 'b', 'c']);
  });

  it('keeps a message exactly 90 days old, and drops one a millisecond older', () => {
    expect(pruneChatMessages([at(90 * DAY, 'edge')], NOW)).toHaveLength(1);
    expect(pruneChatMessages([at(90 * DAY + 1, 'past')], NOW)).toHaveLength(0);
  });

  it('keeps only the newest 100 of a long conversation', () => {
    const many = Array.from({ length: 150 }, (_, i) => at((150 - i) * 1000, `m${i}`));
    const kept = pruneChatMessages(many, NOW);
    expect(kept).toHaveLength(100);
    expect(kept[0].id).toBe('m50');
    expect(kept[99].id).toBe('m149');
  });

  it('treats an unreadable timestamp as old rather than keeping it forever', () => {
    expect(pruneChatMessages([{ id: 'x', text: 'x', isBot: true, timestamp: 'not a date' }], NOW)).toEqual([]);
  });

  it('pushes expiry 90 days past the last activity', () => {
    expect(chatExpiryMs(NOW)).toBe(NOW + 90 * DAY);
  });

  it('accepts only the shared document shape', () => {
    expect(isStoredChatMessage({ id: '1', text: 'hi', isBot: true, timestamp: 'x' })).toBe(true);
    expect(isStoredChatMessage({ id: 1, text: 'hi', isBot: true, timestamp: 'x' })).toBe(false);
    expect(isStoredChatMessage({ id: '1', text: 'hi', sender: 'Bot', timestamp: 'x' })).toBe(false);
    expect(isStoredChatMessage(null)).toBe(false);
  });
});

describe('abandoned conversations are deleted by a TTL policy', () => {
  it('declares chat_sessions.expiresAt as a TTL field override, beside the rateLimits one', () => {
    const indexes = JSON.parse(readFileSync(join(process.cwd(), 'firestore.indexes.json'), 'utf8'));
    const ttl = indexes.fieldOverrides.find(
      (f: { collectionGroup: string; fieldPath: string }) => f.collectionGroup === 'chat_sessions' && f.fieldPath === 'expiresAt'
    );
    expect(ttl, 'chat_sessions.expiresAt TTL override missing').toBeTruthy();
    expect(ttl.ttl).toBe(true);
    // Control: the existing override is still there, so a --force deploy cannot drop it.
    expect(indexes.fieldOverrides.some((f: { collectionGroup: string }) => f.collectionGroup === 'rateLimits')).toBe(true);
  });

  it('chatHistory.ts writes expiresAt on every save and prunes on load and save', () => {
    const src = readFileSync(join(process.cwd(), 'src', 'lib', 'chatHistory.ts'), 'utf8');
    // One builder for every write (active and past conversations alike), one reader for every read.
    expect(src).toMatch(/expiresAt: Timestamp\.fromMillis\(chatExpiryMs\(nowMs\)\)/);
    expect(src.match(/pruneChatMessages\(/g)).toHaveLength(2);
    expect(src.match(/sessionDoc\(/g)!.length).toBeGreaterThanOrEqual(4);
    expect(src).not.toMatch(/setDoc\([^)]*\{\s*messages/);
    // "New conversation" keeps the old one: `current` is only deleted in the same batch that saves it.
    expect(src).toContain('batch.delete(historyRef(uid))');
    expect(src).not.toContain('deleteDoc(historyRef(uid))');
  });
});
