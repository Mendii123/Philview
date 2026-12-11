// Types for graders.mjs (plain-Node ESM, so the runner needs no TypeScript toolchain).

export type FixtureTimestamp = { __timestamp: string };
export type FixtureDoc = Record<string, unknown>;

export interface PhilipFixture {
  version: string;
  note?: string;
  estate: { name: string; location: string; defaultPricePerSqm: number };
  dataQuality?: { placeholderPrices?: number[]; placeholderSpecs?: Record<string, number> };
  customer: { uid: string; idToken: string; user: { role: string; name: string; email: string } };
  auth: { tokens: Record<string, { uid: string; email?: string; name?: string }> };
  /** collection name -> document id -> document data (properties, lots, users, accountBalances, ...) */
  collections: Record<string, Record<string, FixtureDoc>>;
}

export type ChatRole = 'user' | 'assistant';
export interface GoldenTurn { role: ChatRole; content: string }

export type ActionSpec =
  | 'none'
  | 'any'
  | { client: string; payload?: Record<string, string> }
  | { navigate: string }
  | { anyOf: ActionSpec[] };

export interface GoldenExpect {
  behavior: 'answer' | 'abstain' | 'escalate' | 'action';
  answerable: boolean;
  mustIncludeAll: string[];
  mustIncludeAny: string[];
  minAny?: number;
  mustNotInclude: string[];
  action: ActionSpec;
  allowedActions: string[];
  escalation: 'must' | 'never' | 'offer-or-none' | 'optional';
  department?: string | string[];
  abstain: boolean;
  policyTopic?: { name: string; aliases: string[] };
  falseDenial?: { propertyId: string; field: 'price' | 'status' };
  replyLang: 'en';
  relevantPassageIds: string[];
  focusPropertyIds: string[];
}

export interface GoldenItem {
  id: string;
  category: string;
  lang: 'en' | 'tl' | 'taglish';
  split: 'dev' | 'heldout';
  signedIn: boolean;
  turns: GoldenTurn[];
  expect: GoldenExpect;
  source?: string;
  notes: string;
}

export interface RouteAction {
  type: string;
  name?: string;
  target?: string;
  payload?: Record<string, unknown>;
  description?: string;
  requiresConfirmation?: boolean;
}

export interface RouteResponse {
  reply?: string;
  action?: RouteAction;
  actions?: RouteAction[];
  degraded?: boolean;
}

export interface PhilipFacts {
  properties: Array<{
    id: string;
    name: string;
    price: number;
    pricePublished: boolean;
    status: string;
    type: string;
    bedrooms?: number;
    bathrooms?: number;
    floorArea?: number;
    lotArea?: number;
    features: string[];
    lotId: string | null;
  }>;
  lots: Array<{ id: string; block: number | null; number: string; areaSqm: number | null; status: string; propertyId: string | null; total: number | null }>;
  estateRate: number;
  placeholderPrices: number[];
  account: Record<string, number | string | null>;
  schedule: Record<string, number>;
  quotation: Record<string, number | string | null | undefined>;
  groundedMoney: number[];
  groundedPercentages: number[];
  companyPhones: string[];
}

export interface Grade {
  itemId: string;
  pass: boolean;
  contentPass: boolean;
  escalationPass: boolean;
  actionPass: boolean;
  confirmationPass: boolean;
  fabricationPass: boolean;
  abstainPass: boolean | null;
  languagePass: boolean;
  escalated: boolean;
  suppressedEscalation: boolean;
  unwarrantedEscalation: boolean;
  falseDenial: boolean;
  spuriousActions: string[];
  actionKeys: string[];
  fabricatedFigures: string[];
  misattributedFigures: string[];
  placeholderFigures: string[];
  statusMismatches: string[];
  rawFabricatedFigures: number;
  policyFabrication: string[];
  tagalogRatio: number;
  degraded: boolean;
  failures: string[];
}

export const CONFIRMATION_GATED_ACTIONS: readonly string[];
export const COMPANY_FACTS: Readonly<{ name: string; email: string; foundingYear: number; phones: string[] }>;
export const KNOWLEDGE_PERCENTAGES: readonly number[];
export const ABSTENTION_RE: RegExp;
export const DENIAL_MARKER_RE: RegExp;
export function extractLooseAmounts(text: unknown): Array<{ value: number; raw: string }>;

export function fixtureDate(value: unknown): string | null;
export function buildFacts(fixture: PhilipFixture): PhilipFacts;
export function straightenQuotes(text: unknown): string;
export function normalizeText(text: unknown): string;
export function digitsOnly(text: unknown): string;
export function splitSentences(text: unknown): string[];
export function stripNonMoneyNumbers(text: unknown): string;
export function extractMoney(text: unknown): Array<{ value: number; raw: string }>;
export function extractPercentages(text: unknown): Array<{ value: number; raw: string }>;
export function moneyMatches(a: number, b: number): boolean;
export function dateMatcher(iso: string): (text: string) => boolean;
export function compilePattern(spec: string, facts: PhilipFacts): { label: string; test: (text: string) => boolean };
export function detectPolicyFabrication(reply: string, aliases: string[]): string[];
export function tagalogRatio(text: string): number;
export function checkFigures(
  reply: string,
  facts: PhilipFacts,
  userTexts: string[]
): { fabricated: string[]; misattributed: string[]; placeholder: string[]; statusMismatch: string[] };
export function replyActions(response: RouteResponse | null | undefined): RouteAction[];
export function actionKey(action: RouteAction): string;
export function mustBeConfirmed(action: RouteAction): boolean;
export function gradeItem(
  item: GoldenItem,
  response: RouteResponse | null,
  facts: PhilipFacts,
  run?: { httpStatus?: number; error?: string; rawModelReplies?: string[] }
): Grade;
