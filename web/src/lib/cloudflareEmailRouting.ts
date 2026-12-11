/**
 * The smallest Cloudflare Email Routing client the staff-mail feature needs (server only — it
 * carries an API token). Endpoints, per developers.cloudflare.com/api (checked 2026-10-01):
 *
 * - destination addresses (ACCOUNT scope, permission "Email Routing Addresses Write"):
 *   `POST|GET /accounts/{account}/email/routing/addresses`, `GET|DELETE .../addresses/{id}`.
 *   A new address gets Cloudflare's confirmation email; `verified` stays null until it is clicked.
 * - rules (ZONE scope, permission "Email Routing Rules Write"):
 *   `POST /zones/{zone}/email/routing/rules`, `PUT|DELETE .../rules/{id}`. A `literal` matcher's
 *   value may be at most 90 characters, which every address `buildStaffEmail()` can produce fits.
 *
 * Configuration is three environment values; with any missing, `getEmailRoutingConfig()` returns
 * null and every caller treats forwarding as "not connected yet" instead of failing the account
 * operation it rides on. `fetchImpl` is injectable so the suite runs with no network.
 */

const API_BASE = 'https://api.cloudflare.com/client/v4';

export interface EmailRoutingConfig {
  token: string;
  accountId: string;
  zoneId: string;
  fetchImpl?: typeof fetch;
}

export function getEmailRoutingConfig(env: Record<string, string | undefined> = process.env): EmailRoutingConfig | null {
  const token = env.CLOUDFLARE_EMAIL_ROUTING_TOKEN?.trim();
  const accountId = env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const zoneId = env.CLOUDFLARE_ZONE_ID?.trim();
  if (!token || !accountId || !zoneId) return null;
  return { token, accountId, zoneId };
}

export class CloudflareApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly codes: number[]
  ) {
    super(message);
    this.name = 'CloudflareApiError';
  }
}

interface Envelope<T> {
  success?: boolean;
  errors?: Array<{ code?: number; message?: string }>;
  result?: T;
}

async function call<T>(cfg: EmailRoutingConfig, method: string, path: string, body?: unknown): Promise<T> {
  const doFetch = cfg.fetchImpl ?? fetch;
  const res = await doFetch(`${API_BASE}${path}`, {
    method,
    headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await res.json().catch(() => ({}))) as Envelope<T>;
  if (!res.ok || data.success === false) {
    const errors = data.errors ?? [];
    // Never echo the token; Cloudflare's own messages do not contain it.
    const message = errors.map((e) => e.message).filter(Boolean).join('; ') || `Cloudflare API error ${res.status}`;
    throw new CloudflareApiError(message, res.status, errors.map((e) => Number(e.code)).filter(Number.isFinite));
  }
  return data.result as T;
}

export interface DestinationAddress {
  id: string;
  email: string;
  verified: string | null;
}

interface RawDestination {
  id?: string;
  tag?: string;
  email?: string;
  verified?: string | null;
}

function toDestination(raw: RawDestination): DestinationAddress {
  return { id: String(raw.id ?? raw.tag ?? ''), email: String(raw.email ?? '').toLowerCase(), verified: raw.verified ?? null };
}

export async function listDestinationAddresses(cfg: EmailRoutingConfig): Promise<DestinationAddress[]> {
  const out: DestinationAddress[] = [];
  // 50 per page is Cloudflare's maximum; a company's staff list fits in very few pages.
  for (let page = 1; page <= 20; page += 1) {
    const batch = await call<RawDestination[]>(cfg, 'GET', `/accounts/${cfg.accountId}/email/routing/addresses?page=${page}&per_page=50`);
    out.push(...(batch ?? []).map(toDestination));
    if (!batch || batch.length < 50) break;
  }
  return out;
}

export async function getDestinationAddress(cfg: EmailRoutingConfig, id: string): Promise<DestinationAddress> {
  return toDestination(await call<RawDestination>(cfg, 'GET', `/accounts/${cfg.accountId}/email/routing/addresses/${encodeURIComponent(id)}`));
}

/** Creates the destination, or returns the existing one with that email (two staff may share an inbox). */
export async function ensureDestinationAddress(cfg: EmailRoutingConfig, email: string): Promise<DestinationAddress> {
  const wanted = email.toLowerCase();
  const existing = (await listDestinationAddresses(cfg)).find((d) => d.email === wanted);
  if (existing) return existing;
  return toDestination(await call<RawDestination>(cfg, 'POST', `/accounts/${cfg.accountId}/email/routing/addresses`, { email: wanted }));
}

export async function deleteDestinationAddress(cfg: EmailRoutingConfig, id: string): Promise<void> {
  await call<unknown>(cfg, 'DELETE', `/accounts/${cfg.accountId}/email/routing/addresses/${encodeURIComponent(id)}`);
}

export interface ForwardRuleInput {
  address: string;
  forwardTo: string;
  name: string;
  enabled: boolean;
}

function ruleBody(input: ForwardRuleInput) {
  return {
    name: input.name,
    enabled: input.enabled,
    matchers: [{ type: 'literal', field: 'to', value: input.address.toLowerCase() }],
    actions: [{ type: 'forward', value: [input.forwardTo.toLowerCase()] }],
  };
}

export async function createForwardRule(cfg: EmailRoutingConfig, input: ForwardRuleInput): Promise<string> {
  const result = await call<{ id?: string; tag?: string }>(cfg, 'POST', `/zones/${cfg.zoneId}/email/routing/rules`, ruleBody(input));
  const id = String(result?.id ?? result?.tag ?? '');
  if (!id) throw new CloudflareApiError('Cloudflare created the rule but returned no id', 200, []);
  return id;
}

export async function updateForwardRule(cfg: EmailRoutingConfig, ruleId: string, input: ForwardRuleInput): Promise<void> {
  await call<unknown>(cfg, 'PUT', `/zones/${cfg.zoneId}/email/routing/rules/${encodeURIComponent(ruleId)}`, ruleBody(input));
}

interface RawRule {
  id?: string;
  tag?: string;
  name?: string;
  matchers?: Array<{ type?: string; field?: string; value?: string }>;
}

/** The zone's routing rules, as the address each one matches and its name. */
export async function listForwardRules(cfg: EmailRoutingConfig): Promise<Array<{ id: string; address: string; name: string }>> {
  const out: Array<{ id: string; address: string; name: string }> = [];
  for (let page = 1; page <= 20; page += 1) {
    const batch = await call<RawRule[]>(cfg, 'GET', `/zones/${cfg.zoneId}/email/routing/rules?page=${page}&per_page=50`);
    for (const raw of batch ?? []) {
      const to = raw.matchers?.find((m) => m.field === 'to')?.value;
      if (to) out.push({ id: String(raw.id ?? raw.tag ?? ''), address: to.toLowerCase(), name: String(raw.name ?? '') });
    }
    if (!batch || batch.length < 50) break;
  }
  return out;
}

export async function deleteForwardRule(cfg: EmailRoutingConfig, ruleId: string): Promise<void> {
  await call<unknown>(cfg, 'DELETE', `/zones/${cfg.zoneId}/email/routing/rules/${encodeURIComponent(ruleId)}`);
}
