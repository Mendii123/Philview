#!/usr/bin/env node
// Prints a qa:philip result file as plain text for review: node scripts/philip/qa-show.mjs [file] [filter]
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
const dir = 'eval/philip/results';
const file = process.argv[2] && process.argv[2] !== 'latest' ? process.argv[2] : path.join(dir, readdirSync(dir).filter((f) => f.startsWith('qbank-')).sort().pop());
const filter = process.argv[3];
const r = JSON.parse(readFileSync(file, 'utf8'));
const act = (a) => (a.name || `${a.type}${a.target ? ':' + a.target : ''}`) + (a.payload?.department ? `[${a.payload.department}]` : '') + (a.payload?.type ? `{${a.payload.type}}` : '') + (a.requiresConfirmation ? '(confirm)' : '');
for (const [route, res] of Object.entries(r.routes)) {
  for (const group of [...res.categories, ...res.conversations]) {
    if (filter && !group.name.includes(filter)) continue;
    console.log(`\n## [${route}] ${group.name}`);
    for (const x of group.rows) {
      console.log(`- ${x.q}${x.degraded ? '  [DEGRADED]' : ''}${x.status !== 200 ? `  [HTTP ${x.status}]` : ''}\n    ${String(x.reply).replace(/\s+/g, ' ')}${x.actions.length ? `\n    actions: ${x.actions.map(act).join(', ')}` : ''}`);
    }
  }
}
