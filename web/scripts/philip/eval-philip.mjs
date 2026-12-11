#!/usr/bin/env node
// Philip evaluation runner (Philip Grounded Core Plan, Phase 0).
//
//   npm run eval:philip -- --route chat --label baseline --runs 3
//   npm run eval:philip -- --route both --mcp shim --items G001,G002 --runs 10
//   npm run eval:philip -- --route mobile-agent --model fail --label degraded-arm
//   npm run eval:philip -- --dry            # validate the golden set and print the plan; no model call
//
// It runs the golden set (eval/philip/golden.v1.json) against the CURRENT route files with the REAL
// model (HUGGINGFACE_API_KEY from .env.local) and FIXTURE data only (eval/philip/fixture.json),
// then grades every reply (scripts/philip/graders.mjs) and writes a JSON + Markdown report.
//
// SAFETY: the route runs in-process under scripts/philip/vitest.eval.config.mts with firebase-admin
// mocked by a read-only fixture fake. This script reads ONLY HUGGINGFACE_API_KEY, HF_CHAT_MODEL and
// HF_CHAT_PROVIDER from .env.local, and strips every Firebase / Google credential variable from the
// child's environment. Nothing here can read or write production Firestore. See eval/philip/README.md.

import { spawnSync, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildFacts, gradeItem } from './graders.mjs';
import { fnv1a, loadJson, selectItems, validateGoldenSet } from './goldenSet.mjs';
import { aggregate, renderMarkdown } from './report.mjs';
import { OVERRIDE_FLAG, callsSpent, checkBudget, monthKey, readLedger, reserveSpend } from './spendBudget.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const GOLDEN_PATH = path.join(ROOT, 'eval/philip/golden.v1.json');
const FIXTURE_PATH = path.join(ROOT, 'eval/philip/fixture.json');

const USAGE = `Usage: node scripts/philip/eval-philip.mjs [options]
  --route chat|mobile-agent|both   route(s) to evaluate (default chat)
  --label <name>                   report label (default "run")
  --runs <n>                       runs per item (default 1; 3 was 900 calls a full run and drained the shared key, 2026-10-06)
  --mcp off|shim                   off: today's route with MCP_FIREBASE_URL unset (default);
                                   shim: today's route WITH its MCP context, served from the fixture
  --model live|fail|nokey          live: real model (default); fail: every model call throws (degraded
                                   arm); nokey: no HUGGINGFACE_API_KEY (the no-key path)
  --items G001,G002                only these ids
  --split dev|heldout              only this split
  --category <name>                only this category
  --limit <n>                      at most n items (after the filters)
  --rpm <n>                        request starts per minute for live runs (default 18)
  --auth always|required-only      send the fixture token on every item (default, as the real clients
                                   do) or only on items marked signedIn
  --no-android-duplicate           do not repeat the current message in mobile history (v1.10.3 does)
  --timeout-ms <n>                 per-request cap (default 120000)
  --out-dir <dir>                  report directory (default eval/philip/results)
  --verbose                        show the routes' console output
  --over-budget                    run a live evaluation past the month's test-call budget
                                   (scripts/philip/spendBudget.mjs). It spends the credit live Philip
                                   runs on: only with Bench's go for that run
  --dry                            validate and print the plan only`;

function parseArgs(argv) {
  const out = {
    route: 'chat', label: 'run', runs: 1, mcp: 'off', model: 'live', items: [], split: undefined, category: undefined,
    limit: undefined, rpm: 18, auth: 'always', androidDuplicateMessage: true, timeoutMs: 120000,
    outDir: path.join(ROOT, 'eval/philip/results'), verbose: false, dry: false, overBudget: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      const value = argv[i + 1];
      if (value === undefined) throw new Error(`${arg} needs a value`);
      i += 1;
      return value;
    };
    switch (arg) {
      case '--route': out.route = next(); break;
      case '--label': out.label = next(); break;
      case '--runs': out.runs = Number(next()); break;
      case '--mcp': out.mcp = next(); break;
      case '--model': out.model = next(); break;
      case '--items': out.items = next().split(',').map((s) => s.trim()).filter(Boolean); break;
      case '--split': out.split = next(); break;
      case '--category': out.category = next(); break;
      case '--limit': out.limit = Number(next()); break;
      case '--rpm': out.rpm = Number(next()); break;
      case '--auth': out.auth = next(); break;
      case '--no-android-duplicate': out.androidDuplicateMessage = false; break;
      case '--timeout-ms': out.timeoutMs = Number(next()); break;
      case '--out-dir': out.outDir = path.resolve(next()); break;
      case '--verbose': out.verbose = true; break;
      case '--dry': out.dry = true; break;
      case OVERRIDE_FLAG: out.overBudget = true; break;
      case '--help': case '-h': console.log(USAGE); process.exit(0); break;
      default: throw new Error(`Unknown option ${arg}\n${USAGE}`);
    }
  }
  const oneOf = (name, value, allowed) => {
    if (!allowed.includes(value)) throw new Error(`--${name} must be one of ${allowed.join(', ')}`);
  };
  oneOf('route', out.route, ['chat', 'mobile-agent', 'both']);
  oneOf('mcp', out.mcp, ['off', 'shim']);
  oneOf('model', out.model, ['live', 'fail', 'nokey']);
  oneOf('auth', out.auth, ['always', 'required-only']);
  if (out.split !== undefined) oneOf('split', out.split, ['dev', 'heldout']);
  if (!Number.isInteger(out.runs) || out.runs < 1) throw new Error('--runs must be a positive integer');
  if (!/^[a-z0-9._-]+$/i.test(out.label)) throw new Error('--label may use letters, digits, dot, dash and underscore');
  return out;
}

/** Only these keys are ever read from .env.local. */
function readModelEnv() {
  const wanted = ['HF_ZEROGPU_TOKEN', 'HUGGINGFACE_API_KEY', 'HF_CHAT_MODEL', 'HF_CHAT_PROVIDER'];
  const env = {};
  const file = path.join(ROOT, '.env.local');
  if (existsSync(file)) {
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
      const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
      if (!match || !wanted.includes(match[1])) continue;
      env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  }
  for (const key of wanted) if (process.env[key] && !env[key]) env[key] = process.env[key];
  return env;
}

const STRIP_ENV = /^(GOOGLE_APPLICATION_CREDENTIALS|GOOGLE_CLOUD_PROJECT|GCLOUD_PROJECT|FIREBASE_|NEXT_PUBLIC_FIREBASE_|FIRESTORE_EMULATOR_HOST|MCP_FIREBASE_URL|RESEND_API_KEY|CLOUDFLARE_|CRON_SECRET|RECAPTCHA_SECRET_KEY|HF_SPACE_WEB_KEY|HF_ZEROGPU_TOKEN|HUGGINGFACE_API_KEY|HF_CHAT_)/;

function gitInfo() {
  try {
    const sha = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
    const dirty = execFileSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' }).trim().length > 0;
    return { sha, dirty };
  } catch {
    return { sha: 'nogit', dirty: false };
  }
}

function runRoute(route, options, items, modelEnv, workDir) {
  const rawOut = path.join(workDir, `raw-${route}.json`);
  const configPath = path.join(workDir, `config-${route}.json`);
  writeFileSync(
    configPath,
    JSON.stringify({
      route, mcp: options.mcp, model: options.model, runs: options.runs, rpm: options.rpm, auth: options.auth,
      androidDuplicateMessage: options.androidDuplicateMessage, requestTimeoutMs: options.timeoutMs,
      fixturePath: FIXTURE_PATH, rawOut, items,
    })
  );
  const env = {};
  for (const [key, value] of Object.entries(process.env)) if (!STRIP_ENV.test(key)) env[key] = value;
  Object.assign(env, {
    PHILIP_EVAL_CONFIG: configPath,
    PHILIP_EVAL_META: '1',
    // Phase 2 adds a per-uid daily cap; an evaluation must never be starved by it (red team).
    PHILIP_DAILY_TURNS: '1000000',
    NODE_ENV: 'test',
  });
  if (options.model === 'live' && modelEnv.HF_ZEROGPU_TOKEN) env.HF_ZEROGPU_TOKEN = modelEnv.HF_ZEROGPU_TOKEN;
  if (options.model === 'live' && modelEnv.HUGGINGFACE_API_KEY) env.HUGGINGFACE_API_KEY = modelEnv.HUGGINGFACE_API_KEY;
  if (options.model === 'fail') env.HUGGINGFACE_API_KEY = 'philip-eval-forced-failure';
  if (modelEnv.HF_CHAT_MODEL) env.HF_CHAT_MODEL = modelEnv.HF_CHAT_MODEL;
  if (modelEnv.HF_CHAT_PROVIDER) env.HF_CHAT_PROVIDER = modelEnv.HF_CHAT_PROVIDER;

  const vitest = path.join(ROOT, 'node_modules/vitest/vitest.mjs');
  const args = [vitest, 'run', '--config', 'scripts/philip/vitest.eval.config.mts', ...(options.verbose ? [] : ['--silent'])];
  const child = spawnSync(process.execPath, args, { cwd: ROOT, env, stdio: 'inherit' });
  if (child.status !== 0 || !existsSync(rawOut)) {
    throw new Error(`The evaluation harness failed for route ${route} (exit ${child.status}).`);
  }
  return JSON.parse(readFileSync(rawOut, 'utf8'));
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  const golden = loadJson(GOLDEN_PATH);
  const fixture = loadJson(FIXTURE_PATH);
  const problems = validateGoldenSet(golden, fixture);
  if (problems.length) {
    console.error(`Golden set is invalid:\n- ${problems.join('\n- ')}`);
    process.exit(1);
  }
  const items = selectItems(golden, { ids: options.items, split: options.split, category: options.category, limit: options.limit });
  if (items.length === 0) {
    console.error('No golden items match the filters.');
    process.exit(1);
  }
  const routes = options.route === 'both' ? ['chat', 'mobile-agent'] : [options.route];
  const modelEnv = readModelEnv();
  // ZeroGPU calls spend the Space owner's free daily GPU quota, not paid credit, so they are outside the
  // monthly test-call budget (Bench, 2026-10-14). They still share that quota with live customers.
  const paid = options.model === 'live' && !modelEnv.HF_ZEROGPU_TOKEN;
  const requests = items.length * options.runs * routes.length;
  console.log(`[philip-eval] ${items.length} item(s) x ${options.runs} run(s) x ${routes.length} route(s) = ${requests} request(s); model=${options.model}, mcp=${options.mcp}`);
  if (options.dry) {
    if (options.model === 'live' && !paid) console.log('[philip-budget] ZeroGPU Space: no paid credit; this run uses the daily GPU quota live Philip shares.');
    if (paid) console.log(checkBudget({ planned: requests, spent: callsSpent(readLedger(), monthKey()), override: options.overBudget }).message);
    return;
  }
  if (options.model === 'live' && !modelEnv.HF_ZEROGPU_TOKEN && !modelEnv.HUGGINGFACE_API_KEY) {
    console.error('Neither HF_ZEROGPU_TOKEN nor HUGGINGFACE_API_KEY was found in .env.local or the environment (needed for --model live).');
    process.exit(1);
  }
  // Only a paid live run costs money: ZeroGPU, fail and nokey never reach the provider.
  const spend = paid
    ? reserveSpend({ tool: 'eval:philip', label: options.label, planned: requests, override: options.overBudget })
    : null;
  if (spend) console.log(spend.message);
  const used = { calls: 0, promptTokens: 0, completionTokens: 0 };

  const facts = buildFacts(fixture);
  const git = gitInfo();
  const date = new Date().toISOString().slice(0, 10);
  const workDir = path.join(tmpdir(), `philip-eval-${Date.now()}`);
  mkdirSync(workDir, { recursive: true });
  mkdirSync(options.outDir, { recursive: true });

  for (const route of routes) {
    const raw = runRoute(route, options, items, modelEnv, workDir);
    const byId = new Map(items.map((i) => [i.id, i]));
    const graded = raw.results.map((r) => ({
      itemId: r.itemId,
      run: r.run,
      latencyMs: r.latencyMs,
      modelCalls: r.modelCalls,
      promptTokens: r.promptTokens,
      completionTokens: r.completionTokens,
      error: r.error,
      identityResolved: r.identityResolved,
      writeAttempts: r.writeAttempts,
      mcpToolCalls: r.mcpToolCalls,
      response: r.response,
      modelCallLog: r.modelCallLog,
      meta: r.meta,
      grade: gradeItem(byId.get(r.itemId), r.response, facts, { httpStatus: r.httpStatus, error: r.error, rawModelReplies: r.rawModelReplies }),
    }));
    for (const call of graded.flatMap((g) => g.modelCallLog ?? [])) {
      if (!call.ok) continue;
      used.calls += 1;
      used.promptTokens += call.promptTokens ?? 0;
      used.completionTokens += call.completionTokens ?? 0;
    }
    const summary = aggregate(items, graded);
    const signedInReplies = graded.filter((g) => options.auth === 'always' || byId.get(g.itemId).signedIn);
    const header = {
      label: options.label,
      date,
      commit: `${git.sha}${git.dirty ? ' (dirty)' : ''}`,
      implementation: `${route === 'chat' ? 'src/app/api/chat/route.ts' : 'src/app/api/mobile-agent/route.ts'} at this commit (in-process POST)`,
      route,
      mcp: options.mcp === 'shim' ? 'fixture shim of the MCP read tools' : 'off (MCP_FIREBASE_URL unset)',
      model: options.model === 'live' ? (modelEnv.HF_CHAT_MODEL ?? 'openai/gpt-oss-120b') : `${options.model} (no live model)`,
      provider: options.model === 'live' && !paid ? 'ZeroGPU Space Eatsuki14/philview-philip' : modelEnv.HF_CHAT_PROVIDER ?? 'auto-router (unpinned)',
      corpusVersion: raw.corpusVersion ?? 'n/a (no Philip corpus before Phase 1)',
      degradedReplies: graded.filter((g) => g.response?.degraded).length,
      golden: `${golden.version} #${fnv1a(readFileSync(GOLDEN_PATH, 'utf8'))}`,
      fixture: `${fixture.version} #${fnv1a(readFileSync(FIXTURE_PATH, 'utf8'))}`,
      items: items.length,
      runs: options.runs,
      auth: options.auth,
      rateLimit: 'mocked (always allows)',
      dailyCap: 'PHILIP_DAILY_TURNS=1000000 (never starves a run)',
      identityResolvedOnSignedIn: `${signedInReplies.filter((g) => g.identityResolved).length}/${signedInReplies.length}`,
      fixtureWriteAttempts: graded.reduce((s, g) => s + (g.writeAttempts?.length ?? 0), 0),
    };
    const base = `${date}-${options.label}-${route}-${git.sha}`;
    const jsonPath = path.join(options.outDir, `${base}.json`);
    const mdPath = path.join(options.outDir, `${base}.md`);
    writeFileSync(jsonPath, `${JSON.stringify({ header, summary, graded }, null, 2)}\n`);
    writeFileSync(mdPath, renderMarkdown(header, summary));
    const m = summary.metrics;
    console.log(
      `[philip-eval] ${route}: pass ${summary.overall.accuracy}% | answer ${m.answerAccuracy}% | abstain ${m.abstainCorrect}% | ` +
        `escalation ${m.escalationRate}% | fabricated ${m.fabricatedFigures} | p50 ${m.latencyMs.p50} ms | p95 ${m.latencyMs.p95} ms | calls/msg ${m.modelCallsPerMessage.mean}`
    );
    console.log(`[philip-eval] wrote ${path.relative(ROOT, jsonPath)} and ${path.relative(ROOT, mdPath)}`);
  }
  if (spend) {
    spend.settle(used);
    console.log(`[philip-budget] this run made ${used.calls} model call(s): ${used.promptTokens} input and ${used.completionTokens} output tokens.`);
  }
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
