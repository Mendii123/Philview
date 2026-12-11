/**
 * Request-flow steps 0-4, shared by both chat routes (Philip Grounded Core Plan, Phase 1): start the
 * public facts, verify the caller, rate-limit, normalise the history, build the Facts.
 *
 * Order matters and is pinned by the route suites:
 * - the public facts start at handler entry, in parallel with identity (a 60 s per-instance cache, so
 *   this pre-rate-limit work is at most one catalogue read per minute per instance);
 * - users/{uid} is the first doc().get() of the turn;
 * - the rate limit is checked with exactly today's call shape, BEFORE any account read, retrieval or
 *   model call, and fails OPEN after RATE_LIMIT_TIMEOUT_MS;
 * - account data is read only for the verified, non-archived uid.
 */
import { getFirestore } from 'firebase-admin/firestore';
import { checkRateLimit, getClientIp, RATE_LIMIT_ENFORCE } from '@/lib/rateLimit';
import {
  DAILY_MESSAGES_GUEST,
  DAILY_MESSAGES_SIGNED_IN,
  MANILA_UTC_OFFSET_MINUTES,
  MESSAGES_PER_MINUTE,
  PUBLIC_FACTS_COLD_WAIT_MS,
  RATE_LIMIT_TIMEOUT_MS,
  SITE_DAILY_MODEL_TURNS_GUEST,
  SITE_DAILY_MODEL_TURNS_SIGNED_IN,
} from './config';
import type { UsageLimitScope } from './usageLimit';
import { buildPhilipContext, type PhilipContext } from './context';
import { createAdminDataSource, type PhilipDataSource } from './dataSource';
import { loadPublicFacts } from './facts';
import { normalizeHistory, type ChatTurn } from './history';
import { getAdminApp, resolveUserFromToken, type IdentityResult } from './identity';
import { raceWithTimeout } from './time';

export interface PrepareInput {
  route: 'chat' | 'mobile-agent';
  headers: Headers;
  idToken: string;
  message: string;
  rawHistory: unknown;
  appStatePropertyId?: string;
  currentPage?: string;
  /** The widget's last photo search result (photo search v2), unchecked; context.ts validates it. */
  photoMatch?: unknown;
  startedAt: number;
  now: Date;
  /** Tests and the evaluation may inject a data source; production uses the Admin SDK. */
  dataSource?: PhilipDataSource;
}

export type PrepareResult =
  | { kind: 'rate-limited'; scope: UsageLimitScope; retryAfterSeconds: number; identity: IdentityResult }
  | {
      kind: 'ready';
      identity: IdentityResult;
      history: ChatTurn[];
      ctx: PhilipContext;
      data: PhilipDataSource;
      /**
       * Counts this turn against today's site-wide ceiling on model answers and says whether it is
       * spent (answer in basic mode). Call it only once the turn is going to the model: an instant
       * answer never spends the pool (2026-11-09).
       */
      spendModelTurn: () => Promise<boolean>;
      /** The same Facts with every account section loaded (records on demand, `needAccount`). */
      rebuildWithAccount: () => Promise<PhilipContext>;
    };

export function defaultDataSource(): PhilipDataSource {
  return createAdminDataSource(getFirestore(getAdminApp()));
}

export async function preparePhilipTurn(input: PrepareInput): Promise<PrepareResult> {
  const data = input.dataSource ?? defaultDataSource();
  const publicFactsPromise = loadPublicFacts(data, { coldWaitUntilMs: input.startedAt + PUBLIC_FACTS_COLD_WAIT_MS });

  const identity = await resolveUserFromToken(input.idToken);
  const verifiedUid = identity.status === 'verified' ? identity.user.uid : null;

  const rateLimitIdentity = verifiedUid ?? `ip:${getClientIp(input.headers)}`;
  const db = getFirestore(getAdminApp());
  // The burst limit (per route) and the daily cap (ONE counter for web and app together, reset at
  // midnight PHT) run in parallel under the same fail-open timeout. Burst is called first: the route
  // suites read its call shape.
  const [rateLimit, dailyLimit] = await Promise.all([
    raceWithTimeout(
      checkRateLimit({
        db,
        route: input.route,
        identity: rateLimitIdentity,
        limit: MESSAGES_PER_MINUTE,
        windowSeconds: 60,
      }),
      RATE_LIMIT_TIMEOUT_MS
    ),
    raceWithTimeout(
      checkRateLimit({
        db,
        route: 'philip-daily',
        identity: rateLimitIdentity,
        limit: verifiedUid ? DAILY_MESSAGES_SIGNED_IN : DAILY_MESSAGES_GUEST,
        windowSeconds: 86_400,
        windowOffsetSeconds: MANILA_UTC_OFFSET_MINUTES * 60,
      }),
      RATE_LIMIT_TIMEOUT_MS
    ),
  ]);
  for (const [scope, result] of [['minute', rateLimit], ['daily', dailyLimit]] as const) {
    if (result.ok && result.value.limited) {
      console.warn(`[rate-limit] ${input.route} ${scope} exceeded for ${rateLimitIdentity}: ${result.value.count}/${result.value.limit}`);
      if (RATE_LIMIT_ENFORCE) {
        // Let the public-facts read finish in the background; it only fills the cache.
        publicFactsPromise.catch(() => undefined);
        return { kind: 'rate-limited', scope, retryAfterSeconds: result.value.retryAfterSeconds, identity };
      }
    } else if (!result.ok) {
      console.warn(`[rate-limit] ${input.route} ${scope} check ${result.reason}; failing open`);
    }
  }

  const history = normalizeHistory(input.rawHistory, input.message);
  const publicFacts = await publicFactsPromise;
  const contextInput = {
    data,
    publicFacts,
    identity,
    message: input.message,
    history,
    appStatePropertyId: input.appStatePropertyId,
    clientPlatform: input.route === 'chat' ? 'web' as const : 'android' as const,
    currentPage: input.currentPage,
    photoMatch: input.photoMatch,
    now: input.now,
  };
  const ctx = await buildPhilipContext(contextInput);
  const rebuildWithAccount = () => buildPhilipContext({ ...contextInput, loadAllAccount: true });
  // The site-wide ceiling is counted only for a turn that passed its own limits, so a caller who is
  // already blocked cannot spend it for everyone, and guests draw on their own pool, so anonymous
  // traffic cannot switch the model off for customers. The route calls this after answerInstantly(),
  // so only a turn that goes to the model spends it. It fails open like the rest: a caller cannot make
  // Firestore fail, and failing closed would answer the first turn after every cold start in basic mode.
  const spendModelTurn = async (): Promise<boolean> => {
    const siteLimit = await raceWithTimeout(
      checkRateLimit({
        db,
        route: 'philip-site-daily',
        identity: verifiedUid ? 'customers' : 'guests',
        limit: verifiedUid ? SITE_DAILY_MODEL_TURNS_SIGNED_IN : SITE_DAILY_MODEL_TURNS_GUEST,
        windowSeconds: 86_400,
        windowOffsetSeconds: MANILA_UTC_OFFSET_MINUTES * 60,
      }),
      RATE_LIMIT_TIMEOUT_MS
    );
    const spent = RATE_LIMIT_ENFORCE && siteLimit.ok && siteLimit.value.limited;
    if (!siteLimit.ok) {
      console.warn(`[PHILIP_SITE_BUDGET] ${input.route} site-wide check ${siteLimit.reason}; failing open`);
    } else if (spent) {
      console.warn(`[PHILIP_SITE_BUDGET] ${input.route}: ${siteLimit.value.count}/${siteLimit.value.limit} ${verifiedUid ? 'customer' : 'guest'} model turns today; answering in basic mode`);
    }
    return spent;
  };
  return { kind: 'ready', identity, history, ctx, data, spendModelTurn, rebuildWithAccount };
}

/** The additive `meta` field, only when PHILIP_EVAL_META=1 (never set in apphosting.yaml). */
export function evalMeta(ctx: PhilipContext | null, extra: Record<string, unknown>): Record<string, unknown> | undefined {
  if (process.env.PHILIP_EVAL_META !== '1') return undefined;
  return {
    passageIds: ctx?.retrieval.passageIds ?? [],
    retrievalConfident: ctx?.retrieval.confident ?? null,
    focus: ctx?.focus.map((p) => p.id) ?? [],
    sections: ctx?.sections ?? null,
    ...extra,
  };
}
