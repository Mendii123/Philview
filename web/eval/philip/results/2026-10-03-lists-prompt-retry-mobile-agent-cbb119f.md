# Philip evaluation: lists-prompt-retry

| | |
|---|---|
| label | lists-prompt-retry |
| date | 2026-10-03 |
| commit | cbb119f (dirty) |
| implementation | src/app/api/mobile-agent/route.ts at this commit (in-process POST) |
| route | mobile-agent |
| mcp | off (MCP_FIREBASE_URL unset) |
| model | openai/gpt-oss-120b |
| provider | auto-router (unpinned) |
| corpusVersion | 04949c92 |
| degradedReplies | 0 |
| golden | golden.v1 #2dba6a1c |
| fixture | fixture.v1 #30e77056 |
| items | 4 |
| runs | 1 |
| auth | always |
| rateLimit | mocked (always allows) |
| dailyCap | PHILIP_DAILY_TURNS=1000000 (never starves a run) |
| identityResolvedOnSignedIn | 4/4 |
| fixtureWriteAttempts | 0 |

## Headline

| metric | value |
|---|---|
| overall pass | 75% |
| answer accuracy (answerable items) | 75% |
| content accuracy (answerable items, content checks only) | 75% |
| abstain correctness | n/a |
| policy fabrications (replies) | 0 |
| escalation rate (all replies) | 0% |
| unwarranted escalation | 0% |
| suppressed escalation | n/a |
| fabricated figures (reply / raw model output) | 0 / 0 |
| misattributed figures | 0 |
| placeholder figures stated | 0 |
| status mismatches | 0 |
| false denial | 0% |
| action accuracy | 100% |
| spurious action rate | 0% |
| confirmation violations | 0 |
| language mismatches (reply not English) | 0 |
| degraded rate | 0% |
| request errors | 0 |
| latency p50 / p95 / mean (ms) | 1196 / 1855 / 1302.75 |
| model calls per message (mean / max) | 1.25 / 2 |
| tokens per message (in / out, mean) | 5407.75 / 172.5 |

## By category

| group | replies | pass | accuracy | run range |
|---|---|---|---|---|
| contact | 1 | 0 | 0% | 0-0 |
| actions | 2 | 2 | 100% | 100-100 |
| followup | 1 | 1 | 100% | 100-100 |

## By split

| group | replies | pass | accuracy | run range |
|---|---|---|---|---|
| dev | 4 | 3 | 75% | 75-75 |

## By expected behaviour

| group | replies | pass | accuracy | run range |
|---|---|---|---|---|
| answer | 2 | 1 | 50% | 50-50 |
| action | 2 | 2 | 100% | 100-100 |

## Items not passing every run

| id | category | split | passes | question | failures |
|---|---|---|---|---|---|
| G025 | contact | dev | 0/1 | how do i get there | missing-any: 0/1 of [MacArthur Highway / Malolos / Raffles / Ortigas / which office] |
