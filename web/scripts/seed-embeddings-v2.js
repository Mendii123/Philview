const fs = require("fs");
const path = require("path");
const { initializeApp, cert, getApps } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");

/**
 * Photo search v2 reference vectors: one 384-d DINOv2-small vector per listing image (the primary
 * `image` plus every gallery `images[]` entry), written to `propertyEmbeddings/{propertyId}` =
 * { model, vectors: [{ imageUrl, vector }], updatedAt }. `properties.imageEmbedding` (the old 768-d
 * vector installed APKs match against) is never touched.
 *
 * DRY-RUN by default: computes every vector and prints what would be written. `--apply` writes.
 *
 *   $env:GOOGLE_APPLICATION_CREDENTIALS="C:\\path\\to\\service-account.json"
 *   $env:HF_SPACE_WEB_KEY="<the Space's PHILVIEW_VISION_WEB_KEY>"
 *   npm run seed:embeddings:v2 -- [--apply] [--only <propertyId>] [--space-url <url>]
 *
 * Vectors come from the Space's POST /embed/v2 (`views[0]`, the full frame). To compute them WITHOUT the
 * deployed Space, run the Space's own code locally (mobile repo, `vision model/hf_space/README.md`):
 *   pip install -r requirements.txt; PHILVIEW_VISION_WEB_KEY=<any> uvicorn app:app --port 7860
 * and pass `--space-url http://127.0.0.1:7860` with HF_SPACE_WEB_KEY set to the same value. Same code,
 * same preprocessing, so the vectors are identical to the deployed Space's.
 *
 * Re-run after listing images change: a listing without a propertyEmbeddings doc is invisible to v2.
 */

const DEFAULT_SPACE_URL = "https://eatsuki14-philview-vision.hf.space";
const MODEL = "dinov2-small-cls@v1"; // PHOTO_MATCH_MODEL in src/lib/photoMatch.ts
const DIM = 384;

function arg(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const apply = process.argv.includes("--apply");
const only = arg("--only");
const spaceUrl = (arg("--space-url") || DEFAULT_SPACE_URL).replace(/\/+$/, "");

/** The same normalisation as the app's `normalizeStorageUrl` (gs:// to a download URL). */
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

/** Every distinct real image of a listing, primary first. Stock placeholders are not the house. */
function listingImageUrls(data) {
  const raw = [data.image || data.imageUrl || data.thumbnail, ...(Array.isArray(data.images) ? data.images : [])];
  const urls = raw.map((u) => normalizeStorageUrl(typeof u === "string" ? u : "")).filter((u) => /^https?:\/\//.test(u) && !u.includes("unsplash.com"));
  return [...new Set(urls)];
}

async function downloadImage(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status} fetching image`);
  return Buffer.from(await response.arrayBuffer());
}

async function embedFullView(imageBuffer, key) {
  const form = new FormData();
  form.append("file", new Blob([imageBuffer], { type: "image/jpeg" }), "image.jpg");
  const response = await fetch(`${spaceUrl}/embed/v2`, {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(120_000),
    headers: { "X-Philview-Vision-Key": key },
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`/embed/v2 returned ${response.status}: ${text.slice(0, 200)}`);
  }
  const data = await response.json();
  const vector = Array.isArray(data.views) ? data.views[0] : null;
  if (data.model !== MODEL || !Array.isArray(vector) || vector.length !== DIM || !vector.every(Number.isFinite)) {
    throw new Error(`unexpected /embed/v2 payload (model ${data.model}, dim ${vector && vector.length})`);
  }
  return vector.map(Number);
}

async function main() {
  const serviceAccountPath = (process.env.GOOGLE_APPLICATION_CREDENTIALS || "").trim();
  const key = (process.env.HF_SPACE_WEB_KEY || "").trim();
  if (!serviceAccountPath) throw new Error("GOOGLE_APPLICATION_CREDENTIALS must be set to your Firebase service account JSON path.");
  if (!key) throw new Error("HF_SPACE_WEB_KEY must be set (the Space's PHILVIEW_VISION_WEB_KEY, or any value matching a local Space).");
  const serviceAccount = JSON.parse(fs.readFileSync(path.resolve(serviceAccountPath), "utf8"));
  if (!getApps().length) initializeApp({ credential: cert(serviceAccount) });
  const db = getFirestore();

  console.log(`${apply ? "APPLY" : "DRY RUN (no writes; pass --apply to write)"} -- Space ${spaceUrl}/embed/v2, model ${MODEL}\n`);
  const snapshot = await db.collection("properties").get();
  const docs = snapshot.docs.filter((d) => !only || d.id === only);
  let written = 0, failedImages = 0, skipped = 0;

  for (const doc of docs) {
    const data = doc.data();
    const urls = listingImageUrls(data);
    if (urls.length === 0) {
      console.log(`[skip] ${doc.id} "${data.name || "Unnamed"}": no listing image`);
      skipped++;
      continue;
    }
    const vectors = [];
    for (const imageUrl of urls) {
      try {
        vectors.push({ imageUrl, vector: await embedFullView(await downloadImage(imageUrl), key) });
      } catch (err) {
        failedImages++;
        console.log(`  FAILED ${doc.id} image ${urls.indexOf(imageUrl)}: ${err.message}`);
      }
    }
    if (vectors.length === 0) {
      console.log(`[fail] ${doc.id} "${data.name || "Unnamed"}": no image could be embedded; existing doc left as is`);
      continue;
    }
    console.log(`[${apply ? "write" : "would write"}] ${doc.id} "${data.name || "Unnamed"}": ${vectors.length}/${urls.length} images`);
    if (apply) {
      await db.collection("propertyEmbeddings").doc(doc.id).set({ model: MODEL, vectors, updatedAt: FieldValue.serverTimestamp() });
      written++;
    }
  }

  console.log(`\nSummary: ${docs.length} listings, ${apply ? `${written} written` : "nothing written (dry run)"}, ${skipped} skipped, ${failedImages} image(s) failed.`);
  if (failedImages > 0) process.exitCode = 1;
}

if (require.main === module) {
  main().catch((err) => {
    console.error("Fatal:", err.message);
    process.exit(1);
  });
}

module.exports = { listingImageUrls };
