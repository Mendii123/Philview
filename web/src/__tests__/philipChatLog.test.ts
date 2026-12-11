import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getLegalDocument } from '@/lib/legal';

/**
 * Q50, decided by Bench 2026-09-29: Philip's server-side conversation log (the MCP tool
 * `store_chat_message` -> users/{uid}/chat_sessions/{sessionId}/messages/) had no reader anywhere
 * and no deletion period, so it is no longer written. The chat widget's own history
 * (`chatHistory.ts`, chat_sessions/current) is unaffected.
 *
 * The routes are read as source text rather than imported -- both pull firebase-admin,
 * @huggingface and the MCP SDK in at module scope (the clientActionLists.test.ts arrangement).
 */
const route = (...p: string[]) => readFileSync(join(process.cwd(), 'src', 'app', 'api', ...p), 'utf8');

// Call-shaped, not a bare name: each route's comment explaining the removal names the tool, and a
// bare-word probe would read that comment as the call it documents is gone.
const STORE_CALL = /callMcpTool\(\s*[^,]+,\s*["']store_chat_message["']/;

/** Widened in Phase 1 of the Philip Grounded Core Plan: the shared core under src/lib/philip/ too. */
const philipCore = readdirSync(join(process.cwd(), 'src', 'lib', 'philip'))
  .filter((name) => name.endsWith('.ts'))
  .map((name) => [`src/lib/philip/${name}`, readFileSync(join(process.cwd(), 'src', 'lib', 'philip', name), 'utf8')] as const);

describe('Philip no longer keeps a server-side conversation log (Q50)', () => {
  it.each([
    ['chat', route('chat', 'route.ts')],
    ['mobile-agent', route('mobile-agent', 'route.ts')],
  ])('%s route never calls store_chat_message', (_name, src) => {
    expect(src).not.toMatch(STORE_CALL);
  });

  it('the shared core writes no conversation, query or message text anywhere', () => {
    expect(philipCore.length).toBeGreaterThan(5);
    for (const [file, src] of philipCore) {
      expect(src, file).not.toMatch(STORE_CALL);
      // No Firestore write shape at all (document set/update/create with an object, add, transactions).
      expect(src, file).not.toMatch(/store_chat_message|chat_sessions|\.(?:set|update|create|add)\(\s*\{|runTransaction|\.batch\(/);
      // Logs carry counts and labels only: never the message or the reply.
      expect(src, file).not.toMatch(/console\.(?:log|info|warn|error)\([^)]*\b(?:message|reply|content)\b\s*[,)]/);
    }
  });

  it('control: the pattern catches the call, and not a comment naming the tool', () => {
    expect('await callMcpTool(mcp.client, "store_chat_message", {').toMatch(STORE_CALL);
    expect('// the MCP `store_chat_message` log had no reader').not.toMatch(STORE_CALL);
  });

  it('the Privacy Policy no longer describes a log that does not exist', () => {
    const privacy = JSON.stringify(getLegalDocument('privacy'));
    expect(privacy).not.toMatch(/conversation log/i);
    // the widget's own saved history is still real, so it must still be disclosed
    // (QA #21 reworded it: one history for the website and the app, 90 days, clearable.)
    expect(privacy).toMatch(/your conversation with Philip is kept in your account/);
  });
});
