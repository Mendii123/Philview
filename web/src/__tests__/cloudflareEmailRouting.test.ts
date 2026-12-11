import { describe, it, expect, vi } from 'vitest';
import {
  CloudflareApiError,
  type EmailRoutingConfig,
  createForwardRule,
  deleteForwardRule,
  ensureDestinationAddress,
  getEmailRoutingConfig,
  listDestinationAddresses,
  updateForwardRule,
} from '@/lib/cloudflareEmailRouting';

type Call = { url: string; method: string; headers: Record<string, string>; body: unknown };

function fakeCloudflare(responses: Array<{ status?: number; body: unknown }>) {
  const calls: Call[] = [];
  const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
    calls.push({
      url,
      method: String(init.method),
      headers: init.headers as Record<string, string>,
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    });
    const next = responses.shift() ?? { body: { success: true, result: null } };
    return new Response(JSON.stringify(next.body), { status: next.status ?? 200 });
  });
  const cfg: EmailRoutingConfig = { token: 'cf-test-token', accountId: 'acct1', zoneId: 'zone1', fetchImpl: fetchImpl as unknown as typeof fetch };
  return { cfg, calls };
}

describe('getEmailRoutingConfig', () => {
  it('needs all three values, and ignores blank ones', () => {
    expect(getEmailRoutingConfig({})).toBeNull();
    expect(getEmailRoutingConfig({ CLOUDFLARE_EMAIL_ROUTING_TOKEN: 't', CLOUDFLARE_ACCOUNT_ID: 'a' })).toBeNull();
    expect(getEmailRoutingConfig({ CLOUDFLARE_EMAIL_ROUTING_TOKEN: ' ', CLOUDFLARE_ACCOUNT_ID: 'a', CLOUDFLARE_ZONE_ID: 'z' })).toBeNull();
    expect(getEmailRoutingConfig({ CLOUDFLARE_EMAIL_ROUTING_TOKEN: 't', CLOUDFLARE_ACCOUNT_ID: 'a', CLOUDFLARE_ZONE_ID: 'z' })).toEqual({
      token: 't',
      accountId: 'a',
      zoneId: 'z',
    });
  });
});

describe('forward rules', () => {
  it('creates a literal "to" matcher with a forward action, on the zone, with the bearer token', async () => {
    const { cfg, calls } = fakeCloudflare([{ body: { success: true, result: { id: 'rule-1' } } }]);
    const id = await createForwardRule(cfg, { address: 'Maria@philview.org', forwardTo: 'Maria@Gmail.com', name: 'n', enabled: true });
    expect(id).toBe('rule-1');
    expect(calls[0].method).toBe('POST');
    expect(calls[0].url).toBe('https://api.cloudflare.com/client/v4/zones/zone1/email/routing/rules');
    expect(calls[0].headers.Authorization).toBe('Bearer cf-test-token');
    expect(calls[0].body).toEqual({
      name: 'n',
      enabled: true,
      matchers: [{ type: 'literal', field: 'to', value: 'maria@philview.org' }],
      actions: [{ type: 'forward', value: ['maria@gmail.com'] }],
    });
  });

  it('falls back to the deprecated tag when no id is returned', async () => {
    const { cfg } = fakeCloudflare([{ body: { success: true, result: { tag: 'legacy-tag' } } }]);
    expect(await createForwardRule(cfg, { address: 'a@philview.org', forwardTo: 'b@gmail.com', name: 'n', enabled: true })).toBe('legacy-tag');
  });

  it('updates with PUT and deletes with DELETE on the rule id', async () => {
    const { cfg, calls } = fakeCloudflare([{ body: { success: true } }, { body: { success: true } }]);
    await updateForwardRule(cfg, 'rule 1', { address: 'a@philview.org', forwardTo: 'b@gmail.com', name: 'n', enabled: false });
    await deleteForwardRule(cfg, 'rule 1');
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      'PUT https://api.cloudflare.com/client/v4/zones/zone1/email/routing/rules/rule%201',
      'DELETE https://api.cloudflare.com/client/v4/zones/zone1/email/routing/rules/rule%201',
    ]);
    expect((calls[0].body as { enabled: boolean }).enabled).toBe(false);
  });
});

describe('destination addresses', () => {
  it('reuses an existing destination instead of creating a second one', async () => {
    const { cfg, calls } = fakeCloudflare([
      { body: { success: true, result: [{ id: 'd1', email: 'maria@gmail.com', verified: '2026-10-01T00:00:00Z' }] } },
    ]);
    const d = await ensureDestinationAddress(cfg, 'Maria@gmail.com');
    expect(d).toEqual({ id: 'd1', email: 'maria@gmail.com', verified: '2026-10-01T00:00:00Z' });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://api.cloudflare.com/client/v4/accounts/acct1/email/routing/addresses?page=1&per_page=50');
  });

  it('creates a new destination on the account when none matches', async () => {
    const { cfg, calls } = fakeCloudflare([
      { body: { success: true, result: [] } },
      { body: { success: true, result: { id: 'd2', email: 'juan@gmail.com', verified: null } } },
    ]);
    const d = await ensureDestinationAddress(cfg, 'juan@gmail.com');
    expect(d.verified).toBeNull();
    expect(calls[1].method).toBe('POST');
    expect(calls[1].url).toBe('https://api.cloudflare.com/client/v4/accounts/acct1/email/routing/addresses');
    expect(calls[1].body).toEqual({ email: 'juan@gmail.com' });
  });

  it('pages through a full listing', async () => {
    const page1 = Array.from({ length: 50 }, (_, i) => ({ id: `d${i}`, email: `p${i}@gmail.com`, verified: null }));
    const { cfg, calls } = fakeCloudflare([
      { body: { success: true, result: page1 } },
      { body: { success: true, result: [{ id: 'last', email: 'last@gmail.com', verified: null }] } },
    ]);
    expect(await listDestinationAddresses(cfg)).toHaveLength(51);
    expect(calls[1].url).toContain('page=2');
  });
});

describe('errors', () => {
  it("raises Cloudflare's own message and codes, never the token", async () => {
    const { cfg } = fakeCloudflare([
      { status: 403, body: { success: false, errors: [{ code: 10000, message: 'Authentication error' }] } },
    ]);
    const error = await createForwardRule(cfg, { address: 'a@philview.org', forwardTo: 'b@gmail.com', name: 'n', enabled: true }).catch((e) => e);
    expect(error).toBeInstanceOf(CloudflareApiError);
    expect(error.message).toBe('Authentication error');
    expect(error.status).toBe(403);
    expect(error.codes).toEqual([10000]);
    expect(error.message).not.toContain('cf-test-token');
  });

  it('treats success:false on a 200 as a failure', async () => {
    const { cfg } = fakeCloudflare([{ body: { success: false, errors: [{ code: 2020, message: 'Invalid rule' }] } }]);
    await expect(deleteForwardRule(cfg, 'r')).rejects.toMatchObject({ message: 'Invalid rule', codes: [2020] });
  });
});
