/**
 * One-off for **Q50** (Bench, 2026-09-29: "stop it and delete"): removes Philip's server-side
 * conversation log.
 *
 * Until 2026-09-29 both chat routes called the MCP tool `store_chat_message` on every signed-in
 * turn, appending to `users/{uid}/chat_sessions/{sessionId}/messages/` -- one session doc per chat
 * mount, `sessionId` a random UUID. Nothing ever read it back and it had no deletion period. The
 * routes no longer write it (`src/__tests__/philipChatLog.test.ts`); this deletes what is there.
 *
 * **KEEPS `users/{uid}/chat_sessions/current`** -- that is the chat widget's own saved history
 * (`src/lib/chatHistory.ts`), which the Privacy Policy still discloses and customers rely on.
 * Every OTHER doc under `chat_sessions`, with all its subcollections, is deleted.
 *
 * Dry run is the DEFAULT and counts what would go; `--apply` deletes. Both read live data, so both
 * need GOOGLE_APPLICATION_CREDENTIALS. Idempotent.
 *
 * Usage:
 *   node scripts/delete-philip-chat-log.js            # dry run
 *   node scripts/delete-philip-chat-log.js --apply    # deletes
 */

const admin = require("firebase-admin");

const APPLY = process.argv.includes("--apply");
const KEEP_ID = "current";

async function main() {
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    console.error("GOOGLE_APPLICATION_CREDENTIALS is not set (both modes read live data).");
    process.exit(1);
  }
  admin.initializeApp({ credential: admin.credential.applicationDefault() });
  const db = admin.firestore();

  const users = await db.collection("users").listDocuments();
  let sessions = 0;
  let messages = 0;
  let usersTouched = 0;
  let kept = 0;
  for (const user of users) {
    // listDocuments also returns "missing" parents that exist only as a path to a subcollection
    const sessionRefs = await user.collection("chat_sessions").listDocuments();
    let touched = false;
    for (const ref of sessionRefs) {
      if (ref.id === KEEP_ID) {
        kept += 1;
        continue;
      }
      const count = (await ref.collection("messages").count().get()).data().count;
      sessions += 1;
      messages += count;
      touched = true;
      if (APPLY) await db.recursiveDelete(ref);
    }
    if (touched) usersTouched += 1;
  }

  const verb = APPLY ? "DELETED" : "DRY RUN: would delete";
  console.log(`${verb} ${sessions} logged session(s), ${messages} message(s), across ${usersTouched} user(s).`);
  console.log(`Kept ${kept} widget history doc(s) (chat_sessions/${KEEP_ID}).`);
  if (!APPLY && sessions) console.log("Re-run with --apply to delete.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
