import type { Firestore } from "firebase-admin/firestore";
import { Timestamp } from "firebase-admin/firestore";

// C25 enforcement is live — moderate-tier limits (20/min/uid chat & mobile-agent,
// 10/min/IP image-search, 5/min/IP contact) now actually block over-limit callers
// with a 429 + Retry-After header. See the "rate limiting" design note (2026-07-25).
export const RATE_LIMIT_ENFORCE = true;

export type RateLimitResult = {
  limited: boolean;
  count: number;
  limit: number;
  retryAfterSeconds: number;
};

// Firestore document IDs cannot contain "/"; also collapse "." out of IPv4
// identities so they can never collide with Firestore's reserved single/double
// period document ID rules.
const sanitizeIdentity = (identity: string): string => identity.replace(/[/.]/g, "_");

export async function checkRateLimit(params: {
  db: Firestore;
  route: string;
  identity: string;
  limit: number;
  windowSeconds: number;
  /**
   * Shifts where a window starts, in seconds east of UTC. Windows are otherwise aligned to the Unix
   * epoch, so a one-day window would reset at 08:00 Philippine time; Philip's daily cap passes
   * +8 h so it resets at midnight PHT.
   */
  windowOffsetSeconds?: number;
}): Promise<RateLimitResult> {
  const { db, route, identity, limit, windowSeconds, windowOffsetSeconds = 0 } = params;
  const now = Date.now();
  const shifted = now + windowOffsetSeconds * 1000;
  const windowBucket = Math.floor(shifted / (windowSeconds * 1000));
  const docId = `${route}_${sanitizeIdentity(identity)}_${windowBucket}`;
  const retryAfterSeconds = windowSeconds - Math.floor((shifted / 1000) % windowSeconds);

  try {
    const count = await db.runTransaction(async (tx) => {
      const ref = db.collection("rateLimits").doc(docId);
      const snap = await tx.get(ref);
      if (!snap.exists) {
        tx.set(ref, {
          count: 1,
          route,
          identity,
          expiresAt: Timestamp.fromMillis(now + windowSeconds * 2 * 1000),
        });
        return 1;
      }
      const nextCount = ((snap.data()?.count as number | undefined) ?? 0) + 1;
      tx.update(ref, { count: nextCount });
      return nextCount;
    });

    return { limited: count > limit, count, limit, retryAfterSeconds };
  } catch (error) {
    console.error(`[rate-limit] check failed for ${route}/${identity}, failing open:`, error);
    return { limited: false, count: 0, limit, retryAfterSeconds };
  }
}

/**
 * App Hosting APPENDS three entries to `x-forwarded-for` before a request reaches this code: the
 * visitor, its own load balancer (`35.219.201.39`, constant) and a Google front end (varying). That
 * was read from real production requests on 2026-09-23 (Q65), so the visitor is THIRD from the right,
 * and anything a caller sends in the header lands to the LEFT of it, where it can never reach that
 * position.
 *
 * Both obvious answers are wrong here. The last entry is a Google front end, so keying on it spread
 * one visitor across Google's pool and no per-IP limit ever filled; the textbook second-from-right is
 * the constant load balancer, which would put every visitor in ONE bucket. The service's own Cloud
 * Run URL cannot be used to skip the balancer: it answers anonymous requests with 403.
 *
 * If App Hosting ever changes the chain, this number is what moves — re-measure it from a deployed
 * request rather than assuming. A shorter chain did not come through App Hosting at all (local
 * `next dev`/`next start`, tests), so there is nothing to count from and the first entry is the peer.
 */
const APP_HOSTING_APPENDED_HOPS = 3;

export function getClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (!forwarded) return "unknown";
  const parts = forwarded.split(",").map((part) => part.trim());
  const visitor =
    parts.length >= APP_HOSTING_APPENDED_HOPS ? parts[parts.length - APP_HOSTING_APPENDED_HOPS] : parts[0];
  return visitor || "unknown";
}
