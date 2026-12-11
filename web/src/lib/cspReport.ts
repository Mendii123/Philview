/**
 * Turns a CSP violation payload into one log line per DISTINCT violation, for `/api/csp-report`.
 *
 * Pure and Firestore-free so the unit suite can reach it; the route only rate-limits, reads the body
 * and hands it here.
 *
 * **Why a batch is aggregated rather than logged line by line:** Chrome's Reporting API sends every
 * violation a page emits within about a minute as ONE POST. A single Map View emits ~217 — 190 of them
 * the same font origin — so per-entry logging would bury one real signal under a page of repeats.
 * Grouping by directive + blocked origin is exactly the granularity a policy decision needs.
 */

/**
 * Chrome batches, so a real report body is not small. The previous cap of 64 KB answered 21 of the
 * 50 report POSTs in the 30 days to 2026-09-23 with 413 — batches of 100-161 KB from the pages that
 * violated the most, which is why the Maps and font gaps never reached the logs. 1 MB clears the
 * largest batch measured several times over and still refuses a body no browser would send.
 */
export const CSP_REPORT_MAX_BYTES = 1024 * 1024;

export type CspViolationSummary = {
  directive: string;
  /** An origin, or a keyword/scheme (`eval`, `inline`, `blob:`, `data:`) for non-URL violations. */
  blocked: string;
  /** Origin + path only. A query string can hold what a visitor typed. */
  document: string;
  /** `file:line` of the script that caused it, when the browser says — what makes `eval` actionable. */
  source?: string;
  count: number;
};

type Entry = Record<string, unknown>;

const pick = (source: Entry | undefined, ...keys: string[]): string | undefined => {
  if (!source) return undefined;
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "string" && value.length > 0) return value;
    if (typeof value === "number") return String(value);
  }
  return undefined;
};

/**
 * Two wire formats exist: the legacy `report-uri` shape (`{"csp-report": {...}}`) and the Reporting
 * API shape (an ARRAY of `{type, body}`). Which one arrives depends on the browser, so both are read.
 */
export function extractCspReportEntries(parsed: unknown): Entry[] {
  const entries: Entry[] = [];
  if (Array.isArray(parsed)) {
    for (const item of parsed) {
      const body = (item as { body?: unknown } | null)?.body;
      if (body && typeof body === "object") entries.push(body as Entry);
    }
  } else if (parsed && typeof parsed === "object") {
    const legacy = (parsed as { "csp-report"?: unknown })["csp-report"];
    entries.push(legacy && typeof legacy === "object" ? (legacy as Entry) : (parsed as Entry));
  }
  return entries;
}

/** Collapses a blocked URL to what a policy decision needs: its origin, or its keyword/scheme. */
export function blockedKey(blocked: string | undefined): string {
  if (!blocked) return "unknown";
  // Chrome spells these both ways: "blob:https://host/uuid" in the console, bare "blob" in reports.
  if (blocked === "blob" || blocked.startsWith("blob:")) return "blob:";
  if (blocked === "data" || blocked.startsWith("data:")) return "data:";
  try {
    const url = new URL(blocked);
    return url.origin === "null" ? blocked : url.origin;
  } catch {
    // "eval", "inline", "wasm-eval", "trusted-types-sink" — keywords, not URLs.
    return blocked;
  }
}

/** Origin + path, never the query or fragment. Falls back to the raw value when it is not a URL. */
const withoutQuery = (value: string): string => {
  try {
    const url = new URL(value);
    return url.origin === "null" ? value : `${url.origin}${url.pathname}`;
  } catch {
    return value;
  }
};

export function summariseCspViolations(entries: Entry[]): CspViolationSummary[] {
  const groups = new Map<string, CspViolationSummary>();
  for (const entry of entries) {
    const directive = pick(entry, "effectiveDirective", "effective-directive", "violated-directive") ?? "unknown";
    const blocked = blockedKey(pick(entry, "blockedURL", "blocked-uri"));
    const rawDocument = pick(entry, "documentURL", "document-uri");
    const document = rawDocument ? withoutQuery(rawDocument) : "unknown";
    const key = `${directive}\u0000${blocked}\u0000${document}`;

    const existing = groups.get(key);
    if (existing) {
      existing.count += 1;
      continue;
    }
    const sourceFile = pick(entry, "sourceFile", "source-file");
    const line = pick(entry, "lineNumber", "line-number");
    groups.set(key, {
      directive,
      blocked,
      document,
      count: 1,
      ...(sourceFile ? { source: `${withoutQuery(sourceFile)}${line ? `:${line}` : ""}` } : {}),
    });
  }
  return [...groups.values()];
}

/** One grep-able line. The `[csp-report]` prefix is what every log query for these keys on. */
export function formatCspViolation(summary: CspViolationSummary): string {
  const base = `[csp-report] directive=${summary.directive} blocked=${summary.blocked} count=${summary.count} document=${summary.document}`;
  return summary.source ? `${base} source=${summary.source}` : base;
}
