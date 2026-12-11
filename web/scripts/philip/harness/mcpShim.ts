// Fixture-backed stand-in for the READ tools of scripts/mcp/firebase-mcp-server.js, so the "before"
// column can measure today's routes WITH their MCP context (the plan's baseline-fairness rule) without
// a Cloud Run service, an emulator or a credential.
//
// Each tool below is a line-for-line port of the server's handler over the fixture Firestore fake:
// same field normalisation, same defaults, same caps, same error-as-result behaviour. The two write
// tools (store_chat_message, cancel_user_appointment) and get_recent_chat_history are deliberately
// absent: the routes never call them. philipEvalHarness.test.ts pins that every tool a route calls
// is implemented here and is registered by the real server.
//
// Drift risk: if firebase-mcp-server.js changes a handler, this port does not follow. The server is
// slated to leave the chat path in Phase 1, after which this shim is only needed to reproduce the
// baseline column.

import type { FixtureData, FixtureFirestore } from './fixtureFirebase';

export interface McpShimResult {
  content: Array<{ type: 'text'; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

type VerifyToken = (idToken: string) => Promise<{ uid: string; email?: string; name?: string }>;

const normalizeString = (value: unknown) => (typeof value === 'string' ? value : '');
const normalizeNumber = (value: unknown, fallback = 0) => (typeof value === 'number' ? value : fallback);
const normalizeArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const toIsoString = (value: unknown): string | null => {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && value !== null && typeof (value as { toDate?: unknown }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  if (value instanceof Date) return value.toISOString();
  return null;
};

// Copied from firebase-mcp-server.js QUERY_STOP_WORDS.
const QUERY_STOP_WORDS = new Set([
  'a', 'an', 'and', 'or', 'the', 'to', 'for', 'of', 'in', 'on', 'at', 'with', 'no', 'not', 'yes', 'my', 'me', 'i', 'im', 'its',
  'please', 'thanks', 'thank', 'hello', 'hi', 'schedule', 'scheduled', 'scheduling', 'appointment', 'appointments', 'book',
  'booking', 'request', 'requests', 'view', 'viewing', 'consultation', 'type', 'notes', 'note', 'question', 'questions',
  'contact', 'number', 'email', 'phone', 'call', 'text', 'tomorrow', 'today', 'next', 'this', 'monday', 'tuesday',
  'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'am', 'pm', 'morning', 'afternoon', 'evening', 'residential',
  'commercial', 'industrial', 'payment', 'balance', 'property', 'properties', 'listing', 'listings', 'browse', 'details',
  'detail', 'show',
]);

const extractQueryTokens = (query: unknown): string[] => {
  if (typeof query !== 'string') return [];
  return query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .filter((t) => t.length >= 3)
    .filter((t) => !/\d/.test(t))
    .filter((t) => !QUERY_STOP_WORDS.has(t));
};

const tokenMatches = (haystack: string, token: string) =>
  haystack.includes(token) || (token.endsWith('s') && haystack.includes(token.slice(0, -1)));

const cap = (limit: unknown) => (typeof limit === 'number' ? Math.max(1, Math.min(limit, 20)) : null);

const propertyRecord = (id: string, data: FixtureData) => {
  const coords = data.coordinates as { lat?: unknown; lng?: unknown } | undefined;
  return {
    id,
    name: normalizeString(data.name),
    location: normalizeString(data.location),
    price: normalizeNumber(data.price),
    type: normalizeString(data.type),
    status: normalizeString(data.status),
    description: normalizeString(data.description),
    image: normalizeString(data.image),
    features: normalizeArray(data.features).filter((item): item is string => typeof item === 'string'),
    modelUrl:
      normalizeString(data.modelUrl) || normalizeString(data.glbUrl) || normalizeString(data.glb) || normalizeString(data.model) || undefined,
    coordinates:
      coords && typeof coords.lat === 'number' && typeof coords.lng === 'number' ? { lat: coords.lat, lng: coords.lng } : undefined,
  };
};

/** The server's get_company_info fallback literal (settings/company has no writer in production). */
export const MCP_COMPANY_FALLBACK = Object.freeze({
  name: 'Philstar Marketing & Development Inc.',
  address: '11th Floor, Raffles Corporate Center, F. Ortigas Jr. Road, Ortigas Center, Pasig City, Metro Manila',
  phone: '(02) 8706-1092',
  mobile: '0917-890-1726',
  email: 'inquiries@philstarmarketing.com.ph',
  overview:
    'Philippine real estate developer established 1986, offering residential, commercial, and industrial properties, with offices in Ortigas (Pasig), Malolos (Bulacan), and Caloocan.',
});

export const MCP_SHIM_TOOLS = [
  'get_user_profile',
  'list_user_appointments',
  'list_user_inquiries',
  'list_user_quotations',
  'search_properties',
  'get_property_details',
  'get_company_info',
] as const;

export type McpShimToolName = (typeof MCP_SHIM_TOOLS)[number];

export function createMcpShim(db: FixtureFirestore, verifyIdToken: VerifyToken) {
  const verify = async (idToken: unknown) => {
    if (!idToken || typeof idToken !== 'string') throw new Error('Missing Firebase ID token.');
    try {
      return await verifyIdToken(idToken);
    } catch {
      throw new Error('Invalid or expired Firebase ID token.');
    }
  };

  const handlers: Record<McpShimToolName, (args: Record<string, unknown>) => Promise<McpShimResult>> = {
    get_user_profile: async ({ idToken }) => {
      const decoded = await verify(idToken);
      const snap = await db.collection('users').doc(decoded.uid).get();
      const data = (snap.exists ? snap.data() : {}) ?? {};
      if (data.archived) throw new Error('Account is archived.');
      const transactions = normalizeArray(data.transactions).map((raw) => {
        const item = (raw ?? {}) as FixtureData;
        return {
          label: normalizeString(item.label),
          amount: normalizeNumber(item.amount),
          date: normalizeString(item.date),
          type: item.type === 'credit' ? 'credit' : 'debit',
        };
      });
      const creditsFromTx = transactions.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0);
      const debitsFromTx = transactions.filter((t) => t.amount < 0).reduce((s, t) => s + t.amount, 0);
      const balance = normalizeNumber(data.balance);
      const profile = {
        balance,
        credits: typeof data.credits === 'number' ? data.credits : creditsFromTx,
        debits: typeof data.debits === 'number' ? data.debits : debitsFromTx,
        available: typeof data.available === 'number' ? data.available : balance + creditsFromTx + debitsFromTx,
        transactions,
      };
      const user = {
        id: decoded.uid,
        name: typeof data.name === 'string' ? data.name : decoded.name,
        email: typeof data.email === 'string' ? data.email : decoded.email,
        role: typeof data.role === 'string' ? data.role : undefined,
      };
      return { content: [{ type: 'text', text: 'User profile loaded.' }], structuredContent: { user, profile } };
    },

    list_user_appointments: async ({ idToken, status, limit }) => {
      const decoded = await verify(idToken);
      let query = db.collection('appointments').where('userId', '==', decoded.uid);
      if (typeof status === 'string' && status) query = query.where('status', '==', status);
      const max = cap(limit);
      if (max !== null) query = query.limit(max);
      const snap = await query.get();
      const appointments = snap.docs.map((doc) => {
        const data = doc.data() ?? {};
        return {
          id: doc.id,
          userId: normalizeString(data.userId),
          clientName: normalizeString(data.clientName),
          clientEmail: normalizeString(data.clientEmail),
          propertyId: normalizeString(data.propertyId),
          propertyName: normalizeString(data.propertyName),
          date: normalizeString(data.date),
          time: normalizeString(data.time),
          status: normalizeString(data.status) || 'Pending',
          type: normalizeString(data.type) || 'Viewing',
          department: normalizeString(data.department),
          notes: normalizeString(data.notes),
          contact: normalizeString(data.contact),
          responseNote: normalizeString(data.responseNote),
          createdAt: toIsoString(data.createdAt) ?? undefined,
          updatedAt: toIsoString(data.updatedAt) ?? undefined,
        };
      });
      return { content: [{ type: 'text', text: `Loaded ${appointments.length} appointment(s).` }], structuredContent: { appointments } };
    },

    list_user_inquiries: async ({ idToken, limit }) => {
      const decoded = await verify(idToken);
      let query = db.collection('inquiries').where('userId', '==', decoded.uid);
      const max = cap(limit);
      if (max !== null) query = query.limit(max);
      const snap = await query.get();
      const inquiries = snap.docs.map((doc) => {
        const data = doc.data() ?? {};
        return {
          id: doc.id,
          userId: normalizeString(data.userId),
          clientName: normalizeString(data.clientName),
          clientEmail: normalizeString(data.clientEmail),
          propertyId: normalizeString(data.propertyId),
          propertyName: normalizeString(data.propertyName),
          message: normalizeString(data.message),
          date: normalizeString(data.date),
          status: normalizeString(data.status) || 'New',
          response: normalizeString(data.response),
          createdAt: toIsoString(data.createdAt) ?? undefined,
          updatedAt: toIsoString(data.updatedAt) ?? undefined,
        };
      });
      return { content: [{ type: 'text', text: `Loaded ${inquiries.length} inquiry(s).` }], structuredContent: { inquiries } };
    },

    list_user_quotations: async ({ idToken, limit }) => {
      const decoded = await verify(idToken);
      let query = db.collection('quotations').where('customerId', '==', decoded.uid);
      const max = cap(limit);
      if (max !== null) query = query.limit(max);
      const snap = await query.get();
      const quotations = snap.docs.map((doc) => {
        const data = doc.data() ?? {};
        return {
          id: doc.id,
          customerId: normalizeString(data.customerId),
          propertyId: normalizeString(data.propertyId),
          propertyName: normalizeString(data.propertyName),
          totalPrice: normalizeNumber(data.totalPrice),
          downPayment: normalizeNumber(data.downPayment),
          loanAmount: normalizeNumber(data.loanAmount),
          interestRate: normalizeNumber(data.interestRate),
          termMonths: normalizeNumber(data.termMonths),
          estimatedMonthlyAmortization: normalizeNumber(data.estimatedMonthlyAmortization),
          status: normalizeString(data.status) || 'sent',
          validUntil: toIsoString(data.validUntil) ?? undefined,
          createdAt: toIsoString(data.createdAt) ?? undefined,
        };
      });
      return { content: [{ type: 'text', text: `Loaded ${quotations.length} quotation(s).` }], structuredContent: { quotations } };
    },

    search_properties: async ({ idToken, query, location, type, status, limit }) => {
      await verify(idToken);
      const snap = await db.collection('properties').get();
      const queryTokens = extractQueryTokens(query);
      const loc = typeof location === 'string' ? location.toLowerCase() : '';
      const typ = typeof type === 'string' ? type.toLowerCase() : '';
      const sta = typeof status === 'string' ? status.toLowerCase() : '';
      const results: ReturnType<typeof propertyRecord>[] = [];
      snap.forEach((doc) => {
        const data = doc.data() ?? {};
        const record = propertyRecord(doc.id, data);
        if (queryTokens.length > 0) {
          const haystack = `${record.name} ${record.location} ${record.type} ${record.description}`.toLowerCase();
          if (!queryTokens.every((t) => tokenMatches(haystack, t))) return;
        }
        if (loc && !record.location.toLowerCase().includes(loc)) return;
        if (typ && !record.type.toLowerCase().includes(typ)) return;
        if (sta && !record.status.toLowerCase().includes(sta)) return;
        results.push(record);
      });
      const capped = cap(limit) ?? 10;
      const properties = results.slice(0, capped);
      return { content: [{ type: 'text', text: `Found ${properties.length} matching property(s).` }], structuredContent: { properties } };
    },

    get_property_details: async ({ idToken, propertyId, name, query }) => {
      await verify(idToken);
      const snap = await db.collection('properties').get();
      const wanted = (normalizeString(name) || normalizeString(query)).toLowerCase();
      let match: ReturnType<typeof propertyRecord> | null = null;
      snap.forEach((doc) => {
        if (match) return;
        const data = doc.data() ?? {};
        if (typeof propertyId === 'string' && propertyId && doc.id === propertyId) {
          match = propertyRecord(doc.id, data);
          return;
        }
        if (wanted && normalizeString(data.name).toLowerCase().includes(wanted)) match = propertyRecord(doc.id, data);
      });
      if (!match) return { content: [{ type: 'text', text: 'No matching property found.' }], structuredContent: { property: null } };
      return { content: [{ type: 'text', text: 'Property details loaded.' }], structuredContent: { property: match } };
    },

    get_company_info: async ({ idToken }) => {
      await verify(idToken);
      let company: Record<string, string> = { ...MCP_COMPANY_FALLBACK };
      const snap = await db.collection('settings').doc('company').get();
      if (snap.exists) {
        const data = snap.data() ?? {};
        company = Object.fromEntries(
          Object.entries(MCP_COMPANY_FALLBACK).map(([key, fallback]) => [key, typeof data[key] === 'string' ? (data[key] as string) : fallback])
        );
      }
      return { content: [{ type: 'text', text: 'Company information loaded.' }], structuredContent: { company } };
    },
  };

  const calls: string[] = [];
  return {
    calls,
    async callTool(name: string, args: Record<string, unknown>): Promise<McpShimResult> {
      calls.push(name);
      const handler = (handlers as Record<string, (a: Record<string, unknown>) => Promise<McpShimResult>>)[name];
      if (!handler) return { isError: true, content: [{ type: 'text', text: `Tool ${name} not found` }] };
      try {
        return await handler(args ?? {});
      } catch (error) {
        // McpServer turns a thrown handler error into an isError result, not a transport failure.
        return { isError: true, content: [{ type: 'text', text: error instanceof Error ? error.message : String(error) }] };
      }
    },
  };
}
