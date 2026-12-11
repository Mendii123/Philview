const fs = require("fs");
const path = require("path");
const { initializeApp, cert, getApps } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");

/**
 * Seeds Firestore `legalDocuments/{id}` — the Terms and Privacy Policy the Android app renders —
 * from src/lib/legal/legalDocuments.json, the same file web renders directly.
 *
 * Unlike seed-faqs.js, which cuts an array literal out of a .ts file as text, this requires plain
 * JSON, so there is no parse to break. Only documents whose `platforms` includes "android" are
 * written (the Cookie Policy is web-only). Values are strings and arrays only — no
 * serverTimestamp() — so Firestore holds exactly what web shows (the PR #17 lesson).
 *
 * Re-run after EVERY edit to legalDocuments.json, or Android shows an older version than web.
 *
 * Run:
 *   npm run seed:legal -- --dry-run   (prints the payload, writes nothing)
 *   npm run seed:legal                (needs GOOGLE_APPLICATION_CREDENTIALS)
 */
const LEGAL_JSON = path.join(__dirname, "..", "src", "lib", "legal", "legalDocuments.json");
const COLLECTION = "legalDocuments";

function buildSeedDocuments(data = JSON.parse(fs.readFileSync(LEGAL_JSON, "utf8"))) {
  return data.documents
    .filter((doc) => Array.isArray(doc.platforms) && doc.platforms.includes("android"))
    .map((doc) => ({
      id: doc.id,
      data: {
        title: doc.title,
        version: doc.version,
        lastUpdated: doc.lastUpdated,
        status: doc.status,
        sections: doc.sections.map((section) => ({
          id: section.id,
          heading: section.heading,
          paragraphs: section.paragraphs || [],
          items: section.items || [],
        })),
      },
    }));
}

async function main() {
  const docs = buildSeedDocuments();

  if (process.argv.includes("--dry-run")) {
    for (const { id, data } of docs) {
      console.log(`[dry-run] ${COLLECTION}/${id}: "${data.title}" v${data.version} (${data.lastUpdated}, ${data.status}), ${data.sections.length} sections`);
    }
    console.log(`[dry-run] ${docs.length} documents would be written. Nothing was written.`);
    return;
  }

  const serviceAccountPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (!serviceAccountPath) {
    console.error("Set GOOGLE_APPLICATION_CREDENTIALS to your Firebase service account JSON path.");
    process.exit(1);
  }
  const serviceAccount = JSON.parse(fs.readFileSync(path.resolve(serviceAccountPath), "utf8"));
  if (!getApps().length) initializeApp({ credential: cert(serviceAccount) });
  const db = getFirestore();

  const batch = db.batch();
  for (const { id, data } of docs) batch.set(db.collection(COLLECTION).doc(id), data);
  await batch.commit();
  console.log(`Done. ${docs.length} documents written to /${COLLECTION}: ${docs.map((d) => d.id).join(", ")}.`);
}

module.exports = { buildSeedDocuments };

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
