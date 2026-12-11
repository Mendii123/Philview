import { NextRequest } from "next/server";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore as getAdminFirestore } from "firebase-admin/firestore";
import { getAuth as getAdminAuth } from "firebase-admin/auth";
import { getStorage as getAdminStorage } from "firebase-admin/storage";
import { Readable } from "node:stream";
import { checkRateLimit, getClientIp, RATE_LIMIT_ENFORCE } from "@/lib/rateLimit";
import { checkGlbHeader, concatChunks, GLB_HEADER_BYTES } from "@/lib/glbValidation";
import { isProtectedModelPath } from "@/lib/modelPreview";

// Defined locally to match every other route that needs admin (chat, approve-pending,
// image-search all carry their own copy). Deliberately not refactored into a shared helper
// here -- that is a separate change and does not belong inside a hardening fix.
function getAdminApp() {
  if (getApps().length > 0) return getApps()[0]!;
  return initializeApp();
}

const ALLOWED_HOSTS = new Set([
  "firebasestorage.googleapis.com",
  "storage.googleapis.com",
]);

const MAX_BYTES = 100 * 1024 * 1024;

// Generous compared with the other rated routes (image-search is 10/min) because a single page can
// legitimately pull several models, and successful responses are cached for an hour so repeat views
// mostly never reach here. It still caps the amplification described in Q37: this route is
// unauthenticated and streams up to 100 MB per request.
const RATE_LIMIT_PER_MINUTE = 20;

const isAllowed = (url: URL) =>
  url.protocol === "https:" && ALLOWED_HOSTS.has(url.hostname.toLowerCase());

export async function GET(request: NextRequest) {
  const target = request.nextUrl.searchParams.get("url");
  const objectPath = request.nextUrl.searchParams.get("path");

  if (!target && !objectPath) {
    return new Response("Missing url or path", { status: 400 });
  }

  // `?path=` is for the protected models only. Accepting an arbitrary path would turn a
  // verified session into a read of ANY object in the bucket -- including another customer's
  // `users/{uid}/` folder, which `storage.rules` restricts to its owner. The shape test is the
  // allowlist, and it lives in `modelPreview.ts` beside the rule it enforces.
  if (objectPath && !isProtectedModelPath(objectPath)) {
    return new Response("Forbidden path", { status: 403 });
  }

  let parsed: URL | null = null;
  if (!objectPath) {
    try {
      parsed = new URL(target!);
    } catch {
      return new Response("Invalid url", { status: 400 });
    }

    if (!isAllowed(parsed)) {
      return new Response("Forbidden host", { status: 403 });
    }
  }

  // Q37: unauthenticated route streaming up to 100 MB per request. `checkRateLimit` fails OPEN on
  // any Firestore error (it logs and returns `limited: false`), which is what makes it safe to put
  // in front of asset loading -- a rate-limit outage must not become a "no 3D models" outage.
  const identity = `ip:${getClientIp(request.headers)}`;
  const rateLimit = await checkRateLimit({
    db: getAdminFirestore(getAdminApp()),
    route: "glb-proxy",
    identity,
    limit: RATE_LIMIT_PER_MINUTE,
    windowSeconds: 60,
  });
  if (rateLimit.limited) {
    console.warn(`[rate-limit] glb-proxy exceeded for ${identity}: ${rateLimit.count}/${rateLimit.limit}`);
    if (RATE_LIMIT_ENFORCE) {
      return new Response("Too many requests", {
        status: 429,
        headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
      });
    }
  }

  // Two modes, and the second is B87's other door.
  //
  // `?url=` is the original: a public Firebase download URL, proxied for CORS only. It works
  // without a session because the URL carries a download TOKEN, and that token is published in the
  // publicly-readable `properties/{id}` document -- which is the exposure, not the fix.
  //
  // `?path=` is the replacement for the models: a bare object path, no credential in the URL at
  // all, authorised by a verified Firebase ID token in the `Authorization` header and resolved
  // server-side with the Admin SDK. **This is what has to exist before the token can leave the
  // document**, because a client with no token needs some other way to reach the real model.
  //
  // The header is why `PropertyDetailPage` fetches the model itself into a blob URL rather than
  // pointing `<model-viewer src>` at this route: `<model-viewer>` issues a plain GET and cannot
  // send an Authorization header. Passing the ID token in the query string instead would put a
  // live credential into every access log, which is the thing this mode exists to stop.
  let bodyStream: ReadableStream<Uint8Array> | null = null;
  let contentType = "model/gltf-binary";
  let declaredLength = 0;

  if (objectPath) {
    const authorization = request.headers.get("authorization") ?? "";
    const idToken = authorization.toLowerCase().startsWith("bearer ")
      ? authorization.slice(7).trim()
      : "";
    if (!idToken) {
      return new Response("Unauthorized", { status: 401 });
    }
    try {
      await getAdminAuth(getAdminApp()).verifyIdToken(idToken);
    } catch {
      // Deliberately the same 401 as a missing token, and deliberately not logged with the token:
      // "expired" and "forged" are the caller's problem to tell apart, not ours to disclose.
      return new Response("Unauthorized", { status: 401 });
    }

    // The bucket must be named explicitly. `initializeApp()` with no argument takes CREDENTIALS
    // from ADC but never a BUCKET, so `.bucket()` throws `storage/invalid-argument` -- a message
    // that reads as a credentials failure and sends you to check the one thing that was right.
    // The same trap cost a run of `scripts/build-model-previews.js`.
    const bucketName = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ?? "";
    if (!bucketName) {
      console.error("[glb-proxy] NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET is unset; ?path= cannot work");
      return new Response("Storage not configured", { status: 500 });
    }

    const file = getAdminStorage(getAdminApp()).bucket(bucketName).file(objectPath);
    const [exists] = await file.exists();
    if (!exists) {
      return new Response("Not found", { status: 404 });
    }
    const [metadata] = await file.getMetadata();
    declaredLength = Number(metadata.size ?? 0);
    contentType = metadata.contentType ?? "model/gltf-binary";
    if (declaredLength > MAX_BYTES) {
      return new Response("Too large", { status: 413 });
    }
    // `private` rather than the public hour the `?url=` branch uses: this body is only served to a
    // caller who proved a session, so it must never land in a shared cache.
    bodyStream = Readable.toWeb(file.createReadStream()) as ReadableStream<Uint8Array>;
  } else {
    const upstream = await fetch(parsed!.toString(), {
      headers: { Accept: "model/gltf-binary,application/octet-stream,*/*" },
      cache: "no-store",
    });

  // Q37: redirects are followed (the default), so the host validated above is not necessarily the
  // host that answered. Re-check the FINAL url before returning any bytes, which is what stops an
  // allowlisted host bouncing us somewhere internal and exfiltrating the response. Redirects are
  // deliberately still *followed* rather than refused -- Google Storage may legitimately redirect,
  // and refusing outright would risk breaking model loading to close a narrow, Google-controlled path.
    if (upstream.url) {
      let finalUrl: URL | null = null;
      try {
        finalUrl = new URL(upstream.url);
      } catch {
        finalUrl = null;
      }
      if (!finalUrl || !isAllowed(finalUrl)) {
        return new Response("Forbidden host", { status: 403 });
      }
    }

    if (!upstream.ok || !upstream.body) {
      return new Response(`Upstream ${upstream.status}`, { status: upstream.status || 502 });
    }

    contentType = upstream.headers.get("content-type") ?? "model/gltf-binary";
    declaredLength = Number(upstream.headers.get("content-length") ?? 0);
    if (declaredLength > MAX_BYTES) {
      return new Response("Too large", { status: 413 });
    }
    bodyStream = upstream.body;
  }

  // Q40: everything above validates *transport* -- the host, the scheme, the final url after
  // redirects, the size. None of it checks that what came back is actually a model, so an upstream
  // HTTP 200 whose body is an HTML error page was proxied through as a GLB. Android has rejected
  // that on arrival since `79f0e8b`; this is the same check on the web side, from the same rules.
  //
  // The awkward part is that this route streams and must keep streaming: the 100 MB cap depends on
  // never buffering the whole body. So read only far enough to hold the 12-byte header, decide on
  // that, and then re-emit the bytes already read ahead of the untouched remainder. The status code
  // is still uncommitted at that point, which is the whole reason for reading before responding
  // rather than erroring a stream that has already claimed 200.
  if (!bodyStream) {
    return new Response("No body", { status: 502 });
  }
  const reader = bodyStream.getReader();
  const buffered: Uint8Array[] = [];
  let bufferedBytes = 0;
  let upstreamDone = false;

  while (bufferedBytes < GLB_HEADER_BYTES) {
    const { done, value } = await reader.read();
    if (done) {
      upstreamDone = true;
      break;
    }
    if (value && value.byteLength > 0) {
      buffered.push(value);
      bufferedBytes += value.byteLength;
    }
  }

  // Known size, in order of confidence: what upstream declared, else the real count when the body
  // ended inside the header. `null` means genuinely unknown, and the length checks are then skipped
  // rather than invented -- see the note in `checkGlbHeader`.
  const totalBytes = declaredLength > 0 ? declaredLength : upstreamDone ? bufferedBytes : null;
  const header = concatChunks(buffered, Math.min(bufferedBytes, GLB_HEADER_BYTES));
  const check = checkGlbHeader(header, totalBytes, MAX_BYTES);

  if (!check.ok) {
    await reader.cancel().catch(() => {});
    // The reason only, never the url: these are Firebase Storage links and a signed one carries its
    // credential in the query string -- the same rule Android's `redactUrl()` exists to enforce.
    console.warn(`[glb-proxy] upstream body is not a GLB: ${check.reason}`);
    return new Response("Upstream response is not a GLB", { status: 502 });
  }

  let bytesReceived = 0;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of buffered) {
        bytesReceived += chunk.byteLength;
        if (bytesReceived > MAX_BYTES) {
          controller.error(new Error("Response too large"));
          return;
        }
        controller.enqueue(chunk);
      }
      if (upstreamDone) controller.close();
    },
    async pull(controller) {
      const { done, value } = await reader.read();
      if (done) {
        controller.close();
        return;
      }
      if (value && value.byteLength > 0) {
        bytesReceived += value.byteLength;
        if (bytesReceived > MAX_BYTES) {
          controller.error(new Error("Response too large"));
          await reader.cancel().catch(() => {});
          return;
        }
        controller.enqueue(value);
      }
    },
    cancel(reason) {
      return reader.cancel(reason);
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": objectPath ? "private, max-age=3600" : "public, max-age=3600",
    },
  });
}
