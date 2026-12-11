#!/usr/bin/env node
// Re-grade stored Philip evaluation replies with the CURRENT graders, without calling the model again.
//
//   node scripts/philip/regrade-philip.mjs eval/philip/results/<report>.json [more.json ...]
//
// Writes <report>-regraded.json and .md next to each input. Use it whenever the graders change, so
// every "before" and "after" column in a comparison was scored by the same rules (review
// 2026-10-02: the abstain and misattribution graders were too lenient, and old reports had to be
// re-scored to compare fairly). The replies, latencies and token counts are the stored ones.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildFacts, gradeItem } from './graders.mjs';
import { fnv1a, loadJson } from './goldenSet.mjs';
import { aggregate, renderMarkdown } from './report.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const GOLDEN_PATH = path.join(ROOT, 'eval/philip/golden.v1.json');
const FIXTURE_PATH = path.join(ROOT, 'eval/philip/fixture.json');
const GRADERS_PATH = path.join(ROOT, 'scripts/philip/graders.mjs');

const files = process.argv.slice(2);
if (files.length === 0) {
  console.error('Usage: node scripts/philip/regrade-philip.mjs <report.json> [...]');
  process.exit(1);
}

const golden = loadJson(GOLDEN_PATH);
const facts = buildFacts(loadJson(FIXTURE_PATH));
const byId = new Map(golden.items.map((i) => [i.id, i]));
const gradersHash = fnv1a(readFileSync(GRADERS_PATH, 'utf8'));

for (const file of files) {
  const report = JSON.parse(readFileSync(file, 'utf8'));
  const graded = report.graded.map((g) => ({
    ...g,
    grade: gradeItem(byId.get(g.itemId), g.response, facts, { httpStatus: g.httpStatus, error: g.error }),
  }));
  const ids = new Set(graded.map((g) => g.itemId));
  const items = golden.items.filter((i) => ids.has(i.id));
  const summary = aggregate(items, graded);
  const header = { ...report.header, label: `${report.header.label} (regraded)`, graders: `regraded with graders #${gradersHash}` };
  const base = file.replace(/\.json$/, '-regraded');
  writeFileSync(`${base}.json`, `${JSON.stringify({ header, summary, graded }, null, 2)}\n`);
  writeFileSync(`${base}.md`, renderMarkdown(header, summary));
  const before = report.summary.overall.accuracy;
  console.log(`[philip-regrade] ${path.relative(ROOT, file)}: pass ${before}% -> ${summary.overall.accuracy}%`);
}
