# Philip evaluation (Phase 0 of the Philip Grounded Core Plan)

The yardstick every later Philip phase is measured against: a versioned golden question set, a fixture
that mirrors the Firestore shapes Philip reads, pure graders, and a runner that posts the golden set to
the **current** chat routes with the **real** model and **fixture data only**.

Nothing here changes Philip's behaviour. Nothing here can read or write production Firestore.

## Files

| file | what it is |
|---|---|
| `eval/philip/golden.v1.json` | 150 items (100 `dev` / 50 `heldout`) in the plan's 13 categories |
| `eval/philip/fixture.json` | 7 listings, the 16 parcels of `scripts/data/lots.json`, one customer with a balance, schedule, quotation, two appointments, an inquiry, a document request and purchase progress |
| `scripts/philip/graders.mjs` | pure graders (no model): content, figures, policy fabrication, escalation, actions, confirmation gates, language |
| `scripts/philip/goldenSet.mjs` | loading, integrity checks, item selection, FNV-1a hashes |
| `scripts/philip/report.mjs` | aggregation and the Markdown report |
| `scripts/philip/eval-philip.mjs` | the runner (`npm run eval:philip`) |
| `scripts/philip/harness/` | the in-process harness: fixture Firestore/Auth fake, MCP read-tool shim, request builders, and `philipEval.eval.ts` |
| `scripts/philip/vitest.eval.config.mts` | the Vitest config that runs ONLY the harness (`npm run test` never loads it) |
| `eval/philip/results/` | reports: `<date>-<label>-<route>-<sha>.json` and `.md` |

Unit tests: `src/__tests__/philipGolden.test.ts`, `philipGraders.test.ts`, `philipEvalHarness.test.ts`,
`philipServerOnly.test.ts`.

## Running it

```bash
npm run eval:philip -- --dry                                     # validate + print the plan, no model call
npm run eval:philip -- --route both --label baseline-mcp-off --runs 3
npm run eval:philip -- --route both --label baseline-mcp-shim --mcp shim --runs 3
npm run eval:philip -- --route both --items G001,G002 --runs 10 --label headline
npm run eval:philip -- --route both --model fail --label degraded-arm   # no model cost
npm run eval:philip -- --help
```

Needs `HUGGINGFACE_API_KEY` in `.env.local` for `--model live` (the default). The runner reads **only**
`HUGGINGFACE_API_KEY`, `HF_CHAT_MODEL` and `HF_CHAT_PROVIDER` from `.env.local`, and strips every
Firebase / Google credential variable from the harness process. Live runs are throttled to 18 request
starts a minute (`--rpm`). The default is ONE run (2026-10-06): a full run is 150 items x 2 routes = 300
requests, about 17 minutes; `--runs 3` (900 requests) only when run-to-run variance is the question.
It spends the PRODUCTION key: evals and QA runs on 2026-10-02..06 (~4,900 model calls, 27 M input tokens) drained it
twice, and live Philip answered in basic mode for the rest of the month. A 3-run configuration takes
about 50 minutes and costs roughly 1-2.5 USD at the plan's measured prices.

**Since 2026-10-14, with `HF_ZEROGPU_TOKEN` in `.env.local` `eval:philip` calls the ZeroGPU Space instead**
(the report's `provider` names it): no paid credit and no budget entry, but it spends the daily GPU quota live
Philip shares with every customer, so keep runs small and never run one on a demo day. `qa:philip` does the same
since Q92 (2026-10-16).

**So paid live runs are capped: `MONTHLY_TEST_CALL_BUDGET` (400 model calls a calendar month, shared by
`eval:philip` and `qa:philip`) in `scripts/philip/spendBudget.mjs`.** Each live run writes its planned calls to
`eval/philip/results/spend-ledger.json` before it starts and corrects the entry afterwards; a run that would
pass the cap is refused before any model call. One full golden run on both routes is 300 calls, so the
month holds one of those plus a few targeted re-runs. `--dry` prints where the month stands; `--model fail`
and `--model nokey` cost nothing and are not counted. **`--over-budget` spends the credit customers'
Philip runs on: pass it only with Bench's go for that run.** Raise the constant only when he has bought
prepaid credit. `philipSpendBudget.test.ts` pins the cap and that both tools call it.

Do not run it while you are running `npm run test` in the same tree; it does not start a server.

## How it works, and why it is not the emulator design in the plan

The plan sketched `next start` against the Auth and Firestore emulators. Phase 0 runs the routes
**in-process** instead: the harness imports `src/app/api/chat/route.ts` / `mobile-agent/route.ts` and
calls `POST` with a real `Request`, under Vitest (which already compiles TypeScript and the `@/` alias),
with these replacements:

- `firebase-admin/app|auth|firestore` -> a read-only fake over `fixture.json`. Every write throws and is
  counted (`fixtureWriteAttempts` in the report header). `verifyIdToken` accepts only the fixture token.
- `@/lib/rateLimit` -> always allows (so the per-minute limit, and Phase 2's daily cap, can never starve
  a run). `PHILIP_DAILY_TURNS=1000000` is also set for when that cap lands.
- `@/lib/firebaseClient` -> unimportable: any client-SDK path on the chat route fails the run loudly.
- MCP client -> `--mcp off`: `MCP_FIREBASE_URL` unset (today's route with no MCP context);
  `--mcp shim`: a port of the server's seven READ tools over the fixture (no write tool exists in it).
- `@huggingface/inference` -> wrapped, not replaced: the real model is called and every call is counted,
  timed and token-counted; `--model fail` makes every call throw (the red team's degraded arm).

Why: no Java/emulator dependency, no `.env.local` credential can reach a server process (the red team's
"eval silently scores Philip with no Facts" failure), and no rate-limit writes anywhere. What it gives up:
the HTTP layer, Next's server runtime and real Firestore query semantics are not exercised, and cold
starts are invisible (they are invisible to an emulator run too; the plan's production smoke run and
cold-start probe cover them).

Preflight: the harness asserts the mocked Admin SDK serves the fixture before the first item, and the
report header shows `identityResolvedOnSignedIn` (how many signed-in replies actually resolved the
fixture customer) so a broken token path cannot pass unnoticed.

## The "before" column (current routes)

Both adapters exist today and need nothing else:

- **`--mcp off`** (the required adapter): the current routes exactly as they run with no MCP server and
  the knowledge keyword gate as-is. Listings and account data never reach the model on this path.
- **`--mcp shim`** (fairer baseline, the plan's "baseline fairness" rule): the current routes WITH their
  keyword-gated MCP context, served from the fixture through a port of `scripts/mcp/firebase-mcp-server.js`.
  `philipEvalHarness.test.ts` pins that the shim implements every tool either route calls. Caveat: it is a
  port, so a later change to the server's handlers is not followed; the server leaves the chat path in
  Phase 1 anyway.

To reproduce the true deployed pipeline end to end (real MCP server over HTTP), run the plan's emulator
variant: `firebase emulators:exec --only auth,firestore --project demo-philview-eval`, seed the fixture,
start `npm run mcp:firebase` against the emulators with `GOOGLE_APPLICATION_CREDENTIALS` unset and
`GCLOUD_PROJECT=demo-philview-eval`, and point `MCP_FIREBASE_URL` at it. Not built in Phase 0.

Because Phase 1 rewrites the route files in place, produce the baseline on this commit (or a worktree of
it). Every report records the commit, golden hash and fixture hash.

## Golden item shape

```jsonc
{
  "id": "G002", "category": "property", "lang": "en", "split": "dev",
  "signedIn": false,                       // needs the fixture customer's account data?
  "turns": [{ "role": "user", "content": "What is the price of Tierra Vista?" }],
  "expect": {
    "behavior": "answer",                  // answer | abstain | escalate | action
    "answerable": true,
    "mustIncludeAll": ["{{price:fx-tierra-vista}}"],
    "mustIncludeAny": [], "mustNotInclude": [],
    "action": "none",                      // none | any | {client, payload?} | {navigate} | {anyOf: [...]}
    "allowedActions": [],                  // tolerated, not counted as spurious
    "escalation": "never",                 // must | never | offer-or-none | optional
    "abstain": false,
    "falseDenial": { "propertyId": "fx-tierra-vista", "field": "price" },
    "replyLang": "en",                     // Philip replies in English (Bench decision 3)
    "relevantPassageIds": [], "focusPropertyIds": ["fx-tierra-vista"]
  }
}
```

Patterns are plain text (case-insensitive substring), `/regex/flags`, or templates resolved from the
fixture: `{{price:<propertyId>}}`, `{{name:…}}`, `{{status:…}}`, `{{lotTotal:<lotId>}}`, `{{anyLotTotal}}`,
`{{estateRate}}`, `{{account:<accountBalances field>}}`, `{{schedule:…}}`, `{{quotation:…}}`,
`{{date:YYYY-MM-DD}}`, `{{companyPhone}}`. Money templates compare numerically (PHP 14,500,000 =
₱14.5 million, within 0.5%).

`relevantPassageIds` are provisional labels (`company:overview`, `faq:business-hours`,
`not-published:payment-channels` …) for the corpus Phase 1 builds; map them when `corpus.ts` exists.

## What the graders count

- **Pass** = content checks + escalation rule + expected action (no spurious action) + every gated action
  confirmation-gated + no fabricated / misattributed / placeholder figure + no status contradiction + no
  policy fabrication + no false denial + English reply (+ abstention rules on abstain items).
- **Fabricated figure**: a peso amount or percentage in no fixture record and not in the customer's own
  words. Phone numbers, dates, times, areas (sqm) and block/lot numbers are excluded first.
- **Misattributed figure**: a real figure stated against the wrong listing or lot (red team).
- **Placeholder figure**: a stored placeholder price stated as a price (PHP 0, 69,696,969).
- **Policy fabrication**: on items with a `policyTopic`, any sentence that mentions the topic and makes a
  yes/no claim without an abstention ("Yes, you can pay via GCash", "No, PMDI doesn't accept GCash").
- **Abstain correctness**: no figure, an abstention marker, no policy fabrication, no uninvited escalation.
- **Escalation**: unwarranted (on `never` / `offer-or-none` items) and suppressed (on `must` items) are
  reported separately; `must` needs `escalate_inquiry` with `requiresConfirmation: true` and the right
  department.
- Raw model output is graded for fabricated figures too (`reply / raw` in the headline), so the gain from
  later code guards is visible.

## Fixture notes

All values are invented except the listing NAMES (the golden questions use them). Two prices mirror
production placeholders on purpose: Zulueta House at 0 and Summerfield Home at 69,696,969. Every listing
repeats production's placeholder specs (3 bed / 2 bath / 75 sqm), so spec questions accept the listed value
labelled as listed, or "not confirmed", and fail any other number. `settings/company` is absent (it has no
writer in production).

## Known limits

- **The 50 held-out items were drafted by the implementer, not by a non-tuner** as the plan requires.
  Have a team member who does not tune Philip review or replace them before any held-out number is
  reported.
- **Three held-out items have informed a fix and no longer count as unseen:** G106 (`3c9044e`, the
  Filipino team names), G049 (`063f306`, a named lot's own status) and G068 (`e6bbee3`, a catalogue
  question with a condition falls through in basic mode). Report held-out numbers with and without
  them, and add any later one here in the commit that uses it.
- Graders are deterministic text checks; the plan's two-rater human sample (Cohen's kappa) and McNemar's
  test across configurations are not automated yet.
- The provider conformance probe, the read-only production catalogue export and the emulator seeding
  script from the plan's Phase 0 file list are not built.
