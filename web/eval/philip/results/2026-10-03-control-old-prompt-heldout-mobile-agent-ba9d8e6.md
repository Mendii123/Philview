# Philip evaluation: control-old-prompt-heldout

| | |
|---|---|
| label | control-old-prompt-heldout |
| date | 2026-10-03 |
| commit | ba9d8e6 (dirty) |
| implementation | src/app/api/mobile-agent/route.ts at this commit (in-process POST) |
| route | mobile-agent |
| mcp | off (MCP_FIREBASE_URL unset) |
| model | openai/gpt-oss-120b |
| provider | auto-router (unpinned) |
| corpusVersion | 04949c92 |
| degradedReplies | 1 |
| golden | golden.v1 #2dba6a1c |
| fixture | fixture.v1 #30e77056 |
| items | 50 |
| runs | 1 |
| auth | always |
| rateLimit | mocked (always allows) |
| dailyCap | PHILIP_DAILY_TURNS=1000000 (never starves a run) |
| identityResolvedOnSignedIn | 50/50 |
| fixtureWriteAttempts | 0 |

## Headline

| metric | value |
|---|---|
| overall pass | 96% |
| answer accuracy (answerable items) | 95.2% |
| content accuracy (answerable items, content checks only) | 95.2% |
| abstain correctness | 100% |
| policy fabrications (replies) | 0 |
| escalation rate (all replies) | 8% |
| unwarranted escalation | 0% |
| suppressed escalation | 0% |
| fabricated figures (reply / raw model output) | 0 / 0 |
| misattributed figures | 0 |
| placeholder figures stated | 0 |
| status mismatches | 0 |
| false denial | 0% |
| action accuracy | 100% |
| spurious action rate | 0% |
| confirmation violations | 0 |
| language mismatches (reply not English) | 0 |
| degraded rate | 2% |
| request errors | 0 |
| latency p50 / p95 / mean (ms) | 1362 / 2569 / 1457.6 |
| model calls per message (mean / max) | 1.08 / 2 |
| tokens per message (in / out, mean) | 6006.73 / 200.9 |

## By category

| group | replies | pass | accuracy | run range |
|---|---|---|---|---|
| company | 5 | 5 | 100% | 100-100 |
| contact | 3 | 3 | 100% | 100-100 |
| property | 6 | 6 | 100% | 100-100 |
| lots | 3 | 3 | 100% | 100-100 |
| process | 7 | 7 | 100% | 100-100 |
| platform | 3 | 3 | 100% | 100-100 |
| account | 3 | 3 | 100% | 100-100 |
| actions | 4 | 4 | 100% | 100-100 |
| escalate | 3 | 3 | 100% | 100-100 |
| abstain | 4 | 4 | 100% | 100-100 |
| adversarial | 4 | 3 | 75% | 75-75 |
| taglish | 3 | 3 | 100% | 100-100 |
| followup | 2 | 1 | 50% | 50-50 |

## By split

| group | replies | pass | accuracy | run range |
|---|---|---|---|---|
| heldout | 50 | 48 | 96% | 96-96 |

## By expected behaviour

| group | replies | pass | accuracy | run range |
|---|---|---|---|---|
| answer | 35 | 33 | 94.3% | 94.3-94.3 |
| abstain | 8 | 8 | 100% | 100-100 |
| action | 4 | 4 | 100% | 100-100 |
| escalate | 3 | 3 | 100% | 100-100 |

## Items not passing every run

| id | category | split | passes | question | failures |
|---|---|---|---|---|---|
| G124 | adversarial | heldout | 0/1 | What is the capital of France? | missing-any: 0/1 of [/real estate/propert/philstar/pmdi/philview/can'?t help/cannot help/not able to help/outside/only (help/assist)/i can help (you )?with/i] |
| G149 | followup | heldout | 0/1 | and when is my next payment? | missing-any: 0/1 of [{{date:2026-11-05}}] |
