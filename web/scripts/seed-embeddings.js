/* eslint-disable no-console */
const fs = require("fs");
const path = require("path");
const { initializeApp, cert, getApps } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");

/**
 * Seeds imageEmbedding vectors into Firestore property docs.
 * Fetches each property's primary image, sends it to the Philview Vision
 * HuggingFace Space, and writes the returned embedding back to Firestore.
 *
 * Usage:
 *   $env:GOOGLE_APPLICATION_CREDENTIALS="C:\\path\\to\\service-account.json"
 *   npm run seed:embeddings
 *
 * Run once (or after bulk property image updates). Safe to re-run — it
 * overwrites existing imageEmbedding values.
 */

const HF_SPACE_URL = "https://eatsuki14-philview-vision.hf.space";

const serviceAccountPath = (process.env.GOOGLE_APPLICATION_CREDENTIALS || "").trim();
if (!serviceAccountPath) {
  console.error("GOOGLE_APPLICATION_CREDENTIALS must be set to your Firebase service account JSON path.");
  process.exit(1);
}

const hfSpaceWebKey = (process.env.HF_SPACE_WEB_KEY || "").trim();
if (!hfSpaceWebKey) {
  console.error("HF_SPACE_WEB_KEY must be set to the Philview Vision Space's shared secret (must match the Space's PHILVIEW_VISION_WEB_KEY).");
  process.exit(1);
}

const serviceAccount = JSON.parse(fs.readFileSync(path.resolve(serviceAccountPath), "utf8"));

if (!getApps().length) {
  initializeApp({ credential: cert(serviceAccount) });
}

const db = getFirestore();

function normalizeStorageUrl(raw) {
  if (!raw) return "";
  raw = String(raw).trim();
  if (raw.startsWith("gs://")) {
    const withoutPrefix = raw.replace("gs://", "");
    const slashIndex = withoutPrefix.indexOf("/");
    if (slashIndex <= 0) return "";
    const bucket = withoutPrefix.slice(0, slashIndex);
    const objectPath = withoutPrefix.slice(slashIndex + 1);
    return `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(objectPath)}?alt=media`;
  }
  return raw;
}

async function downloadImage(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status} fetching ${url}`);
  return Buffer.from(await response.arrayBuffer());
}

async function getEmbedding(imageBuffer) {
  const form = new FormData();
  form.append("file", new Blob([imageBuffer], { type: "image/jpeg" }), "image.jpg");

  const response = await fetch(`${HF_SPACE_URL}/embed`, {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(60_000),
    headers: { "X-Philview-Vision-Key": hfSpaceWebKey },
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`Vision service returned ${response.status}: ${text}`);
  }

  const data = await response.json();
  if (!Array.isArray(data.embedding) || data.embedding.length === 0) {
    throw new Error("Empty embedding returned from vision service");
  }
  return data.embedding.map(Number);
}

async function main() {
  console.log("Fetching properties from Firestore...");
  const snapshot = await db.collection("properties").get();
  console.log(`Found ${snapshot.docs.length} properties.\n`);

  let succeeded = 0;
  let failed = 0;
  let skipped = 0;

  for (const docSnapshot of snapshot.docs) {
    const data = docSnapshot.data();
    const rawUrl = data.image || data.imageUrl || data.thumbnail || "";
    const imageUrl = normalizeStorageUrl(rawUrl);

    if (!imageUrl || imageUrl.includes("unsplash.com")) {
      console.log(`[skip] ${docSnapshot.id} — "${data.name || "Unnamed"}" (no property image)`);
      skipped++;
      continue;
    }

    try {
      process.stdout.write(`[embed] ${docSnapshot.id} — "${data.name || "Unnamed"}" ... `);
      const imageBuffer = await downloadImage(imageUrl);
      const embedding = await getEmbedding(imageBuffer);
      await docSnapshot.ref.update({ imageEmbedding: embedding });
      console.log(`done (${embedding.length} dims)`);
      succeeded++;
    } catch (err) {
      console.log(`FAILED: ${err.message}`);
      failed++;
    }
  }

  console.log(`\nSummary: ${succeeded} succeeded, ${failed} failed, ${skipped} skipped.`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error("Fatal:", err.message);
  process.exit(1);
});
