#!/usr/bin/env node
// Philip QA question bank runner (Bench, 2026-10-04: "add this to the development help").
//
//   npm run qa:philip                                  # both routes, every question (~30 min)
//   npm run qa:philip -- --route chat --only "Routing,Venues"
//   npm run qa:philip -- --pdf                         # also write the team PDF to Downloads
//
// The bank (eval/philip/qbank/qbank.json) is written for people to read and re-ask by hand: 13
// categories with "what a good answer looks like", plus multi-turn conversations. Unlike the golden
// set (`npm run eval:philip`, fixture data, automatic grading), this runs against the REAL production
// data, read-only, signed in as demo+client@philview.local, and a person reads the answers.
//
// SAFETY / COST:
//   - the routes run in-process (scripts/philip/harness/philipQa.eval.ts); the rate limiter is replaced
//     only inside that process, so nothing is bypassed on the live site and no counter is written;
//   - with HF_ZEROGPU_TOKEN set it calls the ZeroGPU Space, as live Philip does (~2 calls a question on
//     a records question): no paid credit, but the same daily GPU quota live customers share, so ask a
//     few categories at a time (`--only`) and never on a demo day (Q92, 2026-10-16);
//   - without it, it spends the PRODUCTION Hugging Face key's credit, and an exhausted key puts live
//     Philip into basic mode. So a paid run is counted against the month's test-call budget
//     (scripts/philip/spendBudget.mjs) and refused past it; `--over-budget` needs Bench's go for that run;
//   - reads from .env.local only: NEXT_PUBLIC_FIREBASE_API_KEY (sign-in), HF_ZEROGPU_TOKEN,
//     HUGGINGFACE_API_KEY, HF_CHAT_MODEL, HF_CHAT_PROVIDER, GOOGLE_APPLICATION_CREDENTIALS (read-only Admin reads).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { OVERRIDE_FLAG, reserveSpend } from './spendBudget.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const BANK = path.join(ROOT, 'eval/philip/qbank/qbank.json');

function parseArgs(argv) {
  const out = { routes: ['chat', 'mobile-agent'], only: undefined, rpm: 12, pdf: false, verbose: false, overBudget: false, outDir: path.join(ROOT, 'eval/philip/results') };
  for (let i = 0; i < argv.length; i += 1) {
    const next = () => argv[++i];
    switch (argv[i]) {
      case '--route': { const r = next(); out.routes = r === 'both' ? ['chat', 'mobile-agent'] : [r]; break; }
      case '--only': out.only = next().split(',').map((s) => s.trim()).filter(Boolean); break;
      case '--rpm': out.rpm = Number(next()); break;
      case '--pdf': out.pdf = true; break;
      case '--verbose': out.verbose = true; break;
      case OVERRIDE_FLAG: out.overBudget = true; break;
      case '--out-dir': out.outDir = path.resolve(next()); break;
      default: throw new Error(`unknown option ${argv[i]}`);
    }
  }
  return out;
}

function readEnvLocal(keys) {
  const env = {};
  const file = path.join(ROOT, '.env.local');
  if (existsSync(file)) {
    for (const line of readFileSync(file, 'utf8').replace(/^﻿/, '').split(/\r?\n/)) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m && keys.includes(m[1])) env[m[1]] = m[2].trim().replace(/^(['"])(.*)\1$/, '$2');
    }
  }
  for (const key of keys) if (process.env[key] && !env[key]) env[key] = process.env[key];
  return env;
}

// The PUBLIC demo customer (src/lib/demoAccounts.ts ships it in the app's own sign-in page; the E2E
// helpers use it too). Override with PHILIP_QA_EMAIL / PHILIP_QA_PASSWORD to run as another test account.
const QA_EMAIL = process.env.PHILIP_QA_EMAIL || 'demo+client@philview.local';
const QA_PASSWORD = process.env.PHILIP_QA_PASSWORD || 'PhilviewDemoClient123!';

async function demoClientToken(apiKey) {
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${apiKey}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', referer: 'https://philview.org/' },
    body: JSON.stringify({ email: QA_EMAIL, password: QA_PASSWORD, returnSecureToken: true }),
  });
  const json = await res.json();
  if (!json.idToken) throw new Error(`demo client sign-in failed: ${json.error?.message ?? res.status}`);
  return json.idToken;
}

const options = parseArgs(process.argv.slice(2));
const env = readEnvLocal(['NEXT_PUBLIC_FIREBASE_API_KEY', 'HF_ZEROGPU_TOKEN', 'HUGGINGFACE_API_KEY', 'HF_CHAT_MODEL', 'HF_CHAT_PROVIDER', 'GOOGLE_APPLICATION_CREDENTIALS']);
for (const key of ['NEXT_PUBLIC_FIREBASE_API_KEY', 'GOOGLE_APPLICATION_CREDENTIALS']) {
  if (!env[key]) {
    console.error(`${key} is missing from .env.local / the environment.`);
    process.exit(1);
  }
}
if (!env.HF_ZEROGPU_TOKEN && !env.HUGGINGFACE_API_KEY) {
  console.error('Neither HF_ZEROGPU_TOKEN nor HUGGINGFACE_API_KEY is in .env.local / the environment.');
  process.exit(1);
}
// philipChatModel() prefers the Space whenever HF_ZEROGPU_TOKEN is set, so only a run without it is paid.
const paid = !env.HF_ZEROGPU_TOKEN;

// One call per question at least; the harness does not count the second call a records question makes.
const bank = JSON.parse(readFileSync(BANK, 'utf8'));
const wanted = (name) => !options.only || options.only.some((o) => name.includes(o));
const questions =
  bank.categories.filter((c) => wanted(c.name)).reduce((n, c) => n + c.q.length, 0) +
  bank.conversations.filter((c) => wanted(c.name)).reduce((n, c) => n + c.turns.length, 0);
if (!paid) {
  console.log(`[philip-budget] ZeroGPU Space: no paid credit; ${questions * options.routes.length}+ calls from the daily GPU quota live Philip shares.`);
} else {
  try {
    console.log(reserveSpend({ tool: 'qa:philip', label: options.only?.join(',') ?? 'all', planned: questions * options.routes.length, override: options.overBudget }).message);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}

mkdirSync(options.outDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const outPath = path.join(options.outDir, `qbank-${stamp}.json`);
const configPath = path.join(tmpdir(), `philip-qa-${process.pid}.json`);
// An ID token lasts an hour; a full run is ~30 minutes.
writeFileSync(configPath, JSON.stringify({ routes: options.routes, bankPath: BANK, outPath, idToken: await demoClientToken(env.NEXT_PUBLIC_FIREBASE_API_KEY), rpm: options.rpm, only: options.only }));

const childEnv = { ...process.env, PHILIP_QA_CONFIG: configPath, NODE_ENV: 'test', GOOGLE_APPLICATION_CREDENTIALS: env.GOOGLE_APPLICATION_CREDENTIALS };
if (env.HF_ZEROGPU_TOKEN) childEnv.HF_ZEROGPU_TOKEN = env.HF_ZEROGPU_TOKEN;
if (env.HUGGINGFACE_API_KEY) childEnv.HUGGINGFACE_API_KEY = env.HUGGINGFACE_API_KEY;
if (env.HF_CHAT_MODEL) childEnv.HF_CHAT_MODEL = env.HF_CHAT_MODEL;
if (env.HF_CHAT_PROVIDER) childEnv.HF_CHAT_PROVIDER = env.HF_CHAT_PROVIDER;
delete childEnv.FIRESTORE_EMULATOR_HOST;

const vitest = path.join(ROOT, 'node_modules/vitest/vitest.mjs');
const child = spawnSync(process.execPath, [vitest, 'run', '--config', 'scripts/philip/vitest.qa.config.mts', ...(options.verbose ? [] : ['--silent'])], { cwd: ROOT, env: childEnv, stdio: 'inherit' });
if (child.status !== 0 || !existsSync(outPath)) {
  console.error(`\nThe QA harness failed (exit ${child.status}).`);
  process.exit(1);
}
console.log(`\nAnswers: ${path.relative(ROOT, outPath)}`);
if (options.pdf) {
  const pdf = spawnSync(process.execPath, [path.join(ROOT, 'scripts/philip/qa-pdf.mjs'), outPath], { cwd: ROOT, stdio: 'inherit' });
  process.exit(pdf.status ?? 1);
}
