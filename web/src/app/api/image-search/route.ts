import { NextRequest, NextResponse } from 'next/server';
import { collection, getDocs } from 'firebase/firestore';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import { db } from '@/lib/firebaseClient';
import { fetchProperties } from '@/lib/properties';
import { checkRateLimit, getClientIp, RATE_LIMIT_ENFORCE } from '@/lib/rateLimit';
import { isListingRestricted } from '@/lib/listingAccess';
import {
  PHOTO_MATCH_DIM,
  PHOTO_MATCH_MODEL,
  PHOTO_MATCH_TOP,
  photoMatchReply,
  photoVerdict,
  scoreListings,
  type PhotoMatchListing,
} from '@/lib/photoMatch';

function getAdminApp() {
  if (getApps().length > 0) return getApps()[0]!;
  return initializeApp();
}

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_BYTES = 5 * 1024 * 1024;
const HF_SPACE_URL = 'https://eatsuki14-philview-vision.hf.space';
/**
 * Measured 2026-10-31 on the live catalogue: a listing's own photo scores 1.00, while a solid colour, the
 * logo, a bedroom and a 3D render score 0.30-0.44. At the old 0.3 all of those "closely matched" a house.
 * Mirrored on Android (IMAGE_SEARCH_CHAT_MIN_SCORE, MIN_MATCH_CONFIDENCE).
 */
const IMAGE_MATCH_MIN_SIMILARITY = 0.55;

function cosineSim(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0, magA = 0, magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  return denom === 0 ? 0 : dot / denom;
}

async function fetchPropertyEmbeddings(): Promise<Map<string, number[]>> {
  const snapshot = await getDocs(collection(db, 'properties'));
  const map = new Map<string, number[]>();
  for (const doc of snapshot.docs) {
    const raw = doc.data().imageEmbedding;
    if (Array.isArray(raw) && raw.length > 0) {
      const vec = (raw as unknown[]).map(Number).filter((n) => !isNaN(n));
      if (vec.length > 0) map.set(doc.id, vec);
    }
  }
  return map;
}

/** v2 reference vectors (`propertyEmbeddings/`, Admin SDK only: the rules deny every client). */
async function fetchReferenceVectors(): Promise<Array<{ propertyId: string; vectors: number[][] }>> {
  const snapshot = await getAdminFirestore(getAdminApp()).collection('propertyEmbeddings').get();
  const out: Array<{ propertyId: string; vectors: number[][] }> = [];
  for (const doc of snapshot.docs) {
    const data = doc.data();
    if (data.model !== PHOTO_MATCH_MODEL || !Array.isArray(data.vectors)) continue;
    const vectors = (data.vectors as Array<{ vector?: unknown }>)
      .map((entry) => (Array.isArray(entry?.vector) ? (entry.vector as unknown[]).map(Number) : []))
      .filter((v) => v.length === PHOTO_MATCH_DIM && v.every(Number.isFinite));
    if (vectors.length > 0) out.push({ propertyId: doc.id, vectors });
  }
  return out;
}

type EmbedV2Result = { kind: 'ok'; views: number[][] } | { kind: 'starting' } | { kind: 'unavailable'; reason: string };

/** The Space's /embed/v2. 'unavailable' (not deployed yet, an error, a bad payload) means: use v1. */
async function embedV2(imageBuffer: ArrayBuffer, timeoutMs: number): Promise<EmbedV2Result> {
  const form = new FormData();
  form.append('file', new Blob([imageBuffer], { type: 'image/jpeg' }), 'query.jpg');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${HF_SPACE_URL}/embed/v2`, {
      method: 'POST',
      body: form,
      signal: controller.signal,
      headers: { 'X-Philview-Vision-Key': process.env.HF_SPACE_WEB_KEY ?? '' },
    });
    if (res.status === 503) return { kind: 'starting' };
    if (!res.ok) return { kind: 'unavailable', reason: `status ${res.status}` };
    const data = (await res.json()) as { model?: unknown; views?: unknown };
    const views = Array.isArray(data.views)
      ? (data.views as unknown[]).map((v) => (Array.isArray(v) ? v.map(Number) : []))
      : [];
    if (data.model !== PHOTO_MATCH_MODEL || views.length === 0 || views.some((v) => v.length !== PHOTO_MATCH_DIM || !v.every(Number.isFinite))) {
      return { kind: 'unavailable', reason: `unexpected payload (model ${String(data.model)})` };
    }
    return { kind: 'ok', views };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') return { kind: 'starting' };
    return { kind: 'unavailable', reason: err instanceof Error ? err.message : String(err) };
  } finally {
    clearTimeout(timeout);
  }
}

const STARTING_UP_REPLY = 'The vision service is still starting up. Please try again in about 30 seconds.';

async function respondV2(views: number[][], refs: Array<{ propertyId: string; vectors: number[][] }>) {
  const properties = await fetchProperties().catch(() => []);
  const byId = new Map(properties.map((p) => [p.id, p]));
  // A deleted listing's leftover vectors are ignored.
  const scored = scoreListings(views, refs.filter((r) => byId.has(r.propertyId)));
  const verdict = photoVerdict(scored.map((s) => s.score));
  const matches: PhotoMatchListing[] = verdict === 'none' ? [] : scored.slice(0, PHOTO_MATCH_TOP).map((s) => {
    const p = byId.get(s.propertyId)!;
    const restricted = isListingRestricted(p);
    return {
      propertyId: p.id,
      name: p.name,
      score: Math.round(s.score * 1000) / 1000,
      status: p.status,
      restricted,
      ...(restricted ? {} : { location: p.location }),
    };
  });
  console.log('[image-search] v2', verdict, scored.slice(0, PHOTO_MATCH_TOP).map((s) => `${s.propertyId}:${s.score.toFixed(3)}`).join(' '));
  const top = matches[0];
  const action =
    verdict === 'identified' && top && !top.restricted
      ? {
          type: 'client',
          name: 'show_property',
          payload: { propertyId: top.propertyId, propertyName: top.name },
          description: `open ${top.name}`,
          requiresConfirmation: false,
        }
      : verdict === 'none'
        ? { type: 'client', name: 'filter_properties', payload: {}, description: 'browse property listings', requiresConfirmation: false }
        : undefined;
  return NextResponse.json({
    reply: photoMatchReply(verdict, matches),
    ...(action ? { action } : {}),
    version: 2,
    verdict,
    // A taken house shows name and status only (one buyer per house).
    matches: matches.map(({ propertyId, name, score, status, restricted }) => (restricted ? { propertyId, name, score, status } : { propertyId, name, score })),
  });
}

export async function POST(request: NextRequest) {
  // One budget for both Space calls, so a v2 failure falling back to v1 still answers before the
  // widget's 60 s timeout.
  const deadline = Date.now() + 50_000;
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ reply: 'Invalid request format.' }, { status: 400 });
  }

  const imageEntry = formData.get('image');
  if (!imageEntry || !(imageEntry instanceof File)) {
    return NextResponse.json({ reply: 'No image provided.' }, { status: 400 });
  }

  if (!ALLOWED_TYPES.has(imageEntry.type)) {
    return NextResponse.json(
      { reply: 'Please upload a JPEG, PNG, or WebP image.' },
      { status: 400 }
    );
  }

  if (imageEntry.size > MAX_BYTES) {
    return NextResponse.json(
      { reply: 'Image is too large. Please upload an image under 5 MB.' },
      { status: 400 }
    );
  }

  const rateLimitIdentity = `ip:${getClientIp(request.headers)}`;
  const rateLimit = await checkRateLimit({
    db: getAdminFirestore(getAdminApp()),
    route: 'image-search',
    identity: rateLimitIdentity,
    limit: 10,
    windowSeconds: 60,
  });
  if (rateLimit.limited) {
    console.warn(`[rate-limit] image-search exceeded for ${rateLimitIdentity}: ${rateLimit.count}/${rateLimit.limit}`);
    if (RATE_LIMIT_ENFORCE) {
      return NextResponse.json(
        { reply: 'Too many image searches from this connection. Please wait a moment and try again.' },
        { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfterSeconds) } }
      );
    }
  }

  const imageBuffer = await imageEntry.arrayBuffer();

  // Photo search v2 once its reference vectors exist; anything missing on the v2 side falls back to v1.
  const refs = await fetchReferenceVectors().catch((err) => {
    console.warn('[image-search] v2 reference read failed; using v1:', err);
    return [];
  });
  if (refs.length > 0) {
    const v2 = await embedV2(imageBuffer, deadline - Date.now());
    if (v2.kind === 'ok') return respondV2(v2.views, refs);
    if (v2.kind === 'starting') return NextResponse.json({ reply: STARTING_UP_REPLY });
    console.warn(`[image-search] /embed/v2 unavailable (${v2.reason}); using v1`);
  }

  // Call the Philview Vision HF Space — same endpoint used by the mobile app
  // 50s server timeout so we always respond before the 60s client timeout fires
  let queryEmbedding: number[];
  try {
    const embedForm = new FormData();
    // Field name must match the Space's expected parameter: name="file", filename="query.jpg"
    embedForm.append('file', new Blob([imageBuffer], { type: 'image/jpeg' }), 'query.jpg');

    const embedController = new AbortController();
    const embedTimeout = setTimeout(() => embedController.abort(), Math.max(1_000, deadline - Date.now()));

    let res: Response;
    try {
      res = await fetch(`${HF_SPACE_URL}/embed`, {
        method: 'POST',
        body: embedForm,
        signal: embedController.signal,
        headers: { 'X-Philview-Vision-Key': process.env.HF_SPACE_WEB_KEY ?? '' },
      });
    } finally {
      clearTimeout(embedTimeout);
    }

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      console.error('[image-search] embed error', res.status, errBody);
      if (res.status === 503) {
        return NextResponse.json({
          reply: "The vision service is starting up. Please try again in about 30 seconds.",
        });
      }
      throw new Error(`Vision service returned ${res.status}`);
    }

    const data = await res.json() as { embedding?: unknown };
    const raw = data.embedding;
    if (!Array.isArray(raw) || raw.length === 0) {
      throw new Error('Empty embedding returned');
    }
    queryEmbedding = (raw as unknown[]).map(Number).filter((n) => !isNaN(n));
    console.log('[image-search] embedding length:', queryEmbedding.length);
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'AbortError';
    console.error('[image-search] embedding failed:', err);
    return NextResponse.json({
      reply: isTimeout
        ? STARTING_UP_REPLY
        : "I wasn't able to analyze that image right now. Please try again in a moment.",
    });
  }

  // Fetch property metadata and embeddings in parallel
  const [properties, embeddingMap] = await Promise.all([
    fetchProperties().catch(() => []),
    fetchPropertyEmbeddings().catch(() => new Map<string, number[]>()),
  ]);

  console.log('[image-search] properties:', properties.length, 'with embeddings:', embeddingMap.size);

  // Score by cosine similarity; fall back to 0 for properties without embeddings
  const scored = properties
    .map((prop) => {
      const propEmb = embeddingMap.get(prop.id);
      const similarity = propEmb ? cosineSim(queryEmbedding, propEmb) : 0;
      return { prop, similarity };
    })
    .sort((a, b) => b.similarity - a.similarity);

  const best = scored[0];
  console.log('[image-search] best similarity:', best?.similarity);

  if (best && best.similarity > IMAGE_MATCH_MIN_SIMILARITY) {
    return NextResponse.json({
      reply: `I found a property that closely matches your image: **${best.prop.name}** in ${best.prop.location}. Would you like to view it?`,
      action: {
        type: 'client',
        name: 'show_property',
        payload: { propertyId: best.prop.id, propertyName: best.prop.name },
        description: `open ${best.prop.name}`,
        requiresConfirmation: false,
      },
    });
  }

  // No strong match — open the properties list so they can browse
  const noEmbeddings = embeddingMap.size === 0;
  const reply = noEmbeddings
    ? "I analyzed your image but our property database hasn't been indexed for visual search yet. Browse all listings below."
    : "I analyzed your image but couldn't find a close match in our current listings. Browse all properties below.";

  return NextResponse.json({
    reply,
    action: {
      type: 'client',
      name: 'filter_properties',
      payload: {},
      description: 'browse property listings',
      requiresConfirmation: false,
    },
  });
}
