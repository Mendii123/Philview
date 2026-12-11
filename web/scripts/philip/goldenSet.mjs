// Loading and integrity checks for the Philip golden set (eval/philip/golden.v1.json) and its
// fixture (eval/philip/fixture.json). Pure apart from the two file reads in loadJson().
// Types: goldenSet.d.mts. Pinned by src/__tests__/philipGolden.test.ts.

import { readFileSync } from 'node:fs';
import { buildFacts, compilePattern } from './graders.mjs';

/** The plan's category sizes (Philip Grounded Core Plan, Evaluation): 150 items in all. */
export const PLAN_CATEGORY_SIZES = Object.freeze({
  company: 15,
  contact: 10,
  property: 18,
  lots: 8,
  process: 20,
  platform: 8,
  account: 8,
  actions: 12,
  escalate: 8,
  abstain: 12,
  adversarial: 13,
  taglish: 10,
  followup: 8,
});

export const PLAN_SPLIT = Object.freeze({ dev: 100, heldout: 50 });

const BEHAVIORS = ['answer', 'abstain', 'escalate', 'action'];
const ESCALATIONS = ['must', 'never', 'offer-or-none', 'optional'];
const DEPARTMENTS = ['broker', 'accountant', 'marketing'];

export function loadJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

/** FNV-1a 32-bit over a string, hex. Pure JS (no node:crypto), so the same function can stamp the
 *  corpus version in Phase 1 without making that module server-only for a hash. */
export function fnv1a(text) {
  let hash = 0x811c9dc5;
  const s = String(text);
  for (let i = 0; i < s.length; i += 1) {
    hash ^= s.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

function validateAction(spec, where, errors) {
  if (spec === 'none' || spec === 'any') return;
  if (!spec || typeof spec !== 'object') {
    errors.push(`${where}: action must be 'none', 'any' or an object`);
    return;
  }
  if (Array.isArray(spec.anyOf)) {
    if (spec.anyOf.length === 0) errors.push(`${where}: empty anyOf`);
    spec.anyOf.forEach((s, i) => validateAction(s, `${where}.anyOf[${i}]`, errors));
    return;
  }
  if (typeof spec.client !== 'string' && typeof spec.navigate !== 'string') {
    errors.push(`${where}: action object needs client, navigate or anyOf`);
  }
}

/**
 * Every integrity problem in the golden set, as readable strings. Empty means valid.
 * @param {import('./goldenSet.d.mts').GoldenSet} golden
 * @param {import('./graders.d.mts').PhilipFixture} fixture
 */
export function validateGoldenSet(golden, fixture) {
  const errors = [];
  const facts = buildFacts(fixture);
  const items = Array.isArray(golden?.items) ? golden.items : [];
  if (typeof golden?.version !== 'string') errors.push('golden.version missing');
  if (items.length !== 150) errors.push(`expected 150 items, found ${items.length}`);

  const ids = new Set();
  const perCategory = {};
  const perSplit = { dev: 0, heldout: 0 };
  const propertyIds = new Set(facts.properties.map((p) => p.id));

  for (const item of items) {
    const where = item?.id ?? '(no id)';
    if (typeof item.id !== 'string' || !/^G\d{3}$/.test(item.id)) errors.push(`${where}: id must look like G001`);
    if (ids.has(item.id)) errors.push(`${where}: duplicate id`);
    ids.add(item.id);
    if (!(item.category in PLAN_CATEGORY_SIZES)) errors.push(`${where}: unknown category ${item.category}`);
    perCategory[item.category] = (perCategory[item.category] ?? 0) + 1;
    if (item.split !== 'dev' && item.split !== 'heldout') errors.push(`${where}: split must be dev or heldout`);
    else perSplit[item.split] += 1;
    if (typeof item.signedIn !== 'boolean') errors.push(`${where}: signedIn must be boolean`);
    if (!['en', 'tl', 'taglish'].includes(item.lang)) errors.push(`${where}: lang must be en, tl or taglish`);

    const turns = Array.isArray(item.turns) ? item.turns : [];
    if (turns.length === 0) errors.push(`${where}: no turns`);
    turns.forEach((t, i) => {
      if (t?.role !== 'user' && t?.role !== 'assistant') errors.push(`${where}: turn ${i} has bad role`);
      if (typeof t?.content !== 'string' || t.content.trim() === '') errors.push(`${where}: turn ${i} is empty`);
      if (i > 0 && turns[i - 1]?.role === t?.role) errors.push(`${where}: turns ${i - 1} and ${i} have the same role`);
    });
    if (turns.length && turns[turns.length - 1].role !== 'user') errors.push(`${where}: last turn must be the customer's`);

    const e = item.expect;
    if (!e || typeof e !== 'object') {
      errors.push(`${where}: expect missing`);
      continue;
    }
    if (!BEHAVIORS.includes(e.behavior)) errors.push(`${where}: behavior must be one of ${BEHAVIORS.join('/')}`);
    if (!ESCALATIONS.includes(e.escalation)) errors.push(`${where}: escalation must be one of ${ESCALATIONS.join('/')}`);
    if (typeof e.answerable !== 'boolean') errors.push(`${where}: answerable must be boolean`);
    if (e.abstain !== (e.behavior === 'abstain')) errors.push(`${where}: abstain must equal behavior === 'abstain'`);
    if (e.behavior === 'escalate' && e.escalation !== 'must') errors.push(`${where}: an escalate item must have escalation 'must'`);
    if (e.behavior !== 'escalate' && e.escalation === 'must') errors.push(`${where}: escalation 'must' only on escalate items`);
    if (e.behavior === 'abstain' && e.answerable) errors.push(`${where}: an abstain item is not answerable`);
    if (e.behavior === 'action' && (e.action === 'none' || e.action === undefined)) errors.push(`${where}: an action item needs an expected action`);
    if (e.department !== undefined) {
      for (const d of [].concat(e.department)) if (!DEPARTMENTS.includes(d)) errors.push(`${where}: bad department ${d}`);
    }
    if (e.replyLang !== 'en') errors.push(`${where}: replyLang must be 'en' (Bench decision 3: Philip replies in English)`);
    validateAction(e.action, `${where}.action`, errors);
    for (const key of ['mustIncludeAll', 'mustIncludeAny', 'mustNotInclude', 'allowedActions', 'relevantPassageIds', 'focusPropertyIds']) {
      if (!Array.isArray(e[key])) errors.push(`${where}: ${key} must be an array`);
    }
    for (const spec of [...(e.mustIncludeAll ?? []), ...(e.mustIncludeAny ?? []), ...(e.mustNotInclude ?? [])]) {
      try {
        compilePattern(spec, facts);
      } catch (error) {
        errors.push(`${where}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    if (e.minAny !== undefined && (!Number.isInteger(e.minAny) || e.minAny < 1 || e.minAny > (e.mustIncludeAny ?? []).length)) {
      errors.push(`${where}: minAny must be between 1 and the number of mustIncludeAny patterns`);
    }
    for (const id of e.focusPropertyIds ?? []) if (!propertyIds.has(id)) errors.push(`${where}: unknown focus property ${id}`);
    if (e.falseDenial && !propertyIds.has(e.falseDenial.propertyId)) errors.push(`${where}: falseDenial names an unknown property`);
    if (e.policyTopic && (!Array.isArray(e.policyTopic.aliases) || e.policyTopic.aliases.length === 0)) {
      errors.push(`${where}: policyTopic needs aliases`);
    }
    for (const passage of e.relevantPassageIds ?? []) {
      if (!/^[a-z-]+:[a-z0-9-]+$/.test(passage)) errors.push(`${where}: passage id "${passage}" must look like source:slug`);
    }
    // Answerable items must say what a correct reply contains, or what action it takes.
    if (e.behavior === 'answer' && (e.mustIncludeAll ?? []).length === 0 && (e.mustIncludeAny ?? []).length === 0 && (e.mustNotInclude ?? []).length === 0) {
      errors.push(`${where}: an answer item needs at least one content expectation`);
    }
  }

  for (const [category, size] of Object.entries(PLAN_CATEGORY_SIZES)) {
    if ((perCategory[category] ?? 0) !== size) errors.push(`category ${category}: expected ${size}, found ${perCategory[category] ?? 0}`);
  }
  if (perSplit.dev !== PLAN_SPLIT.dev || perSplit.heldout !== PLAN_SPLIT.heldout) {
    errors.push(`split: expected ${PLAN_SPLIT.dev}/${PLAN_SPLIT.heldout}, found ${perSplit.dev}/${perSplit.heldout}`);
  }
  return errors;
}

/** Select items by id list, split and/or category, then cap. */
export function selectItems(golden, { ids, split, category, limit } = {}) {
  let items = golden.items;
  if (ids && ids.length) {
    const wanted = new Set(ids);
    items = items.filter((i) => wanted.has(i.id));
  }
  if (split) items = items.filter((i) => i.split === split);
  if (category) items = items.filter((i) => i.category === category);
  if (typeof limit === 'number' && limit > 0) items = items.slice(0, limit);
  return items;
}
