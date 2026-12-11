# Philip evaluation: phase1-wip

| | |
|---|---|
| label | phase1-wip |
| date | 2026-10-02 |
| commit | d1ca678 |
| implementation | src/app/api/chat/route.ts at this commit (in-process POST) |
| route | chat |
| mcp | off (MCP_FIREBASE_URL unset) |
| model | openai/gpt-oss-120b |
| provider | auto-router (unpinned) |
| corpusVersion | 1cf0f540 |
| degradedReplies | 0 |
| golden | golden.v1 #2dba6a1c |
| fixture | fixture.v1 #30e77056 |
| items | 100 |
| runs | 1 |
| auth | always |
| rateLimit | mocked (always allows) |
| dailyCap | PHILIP_DAILY_TURNS=1000000 (never starves a run) |
| identityResolvedOnSignedIn | 100/100 |
| fixtureWriteAttempts | 0 |

## Headline

| metric | value |
|---|---|
| overall pass | 94% |
| answer accuracy (answerable items) | 93.3% |
| content accuracy (answerable items, content checks only) | 95.6% |
| abstain correctness | 100% |
| policy fabrications (replies) | 0 |
| escalation rate (all replies) | 6% |
| unwarranted escalation | 0% |
| suppressed escalation | 0% |
| fabricated figures (reply / raw model output) | 0 / 0 |
| misattributed figures | 1 |
| placeholder figures stated | 0 |
| status mismatches | 0 |
| false denial | 0% |
| action accuracy | 88.9% |
| spurious action rate | 0% |
| confirmation violations | 0 |
| language mismatches (reply not English) | 0 |
| degraded rate | 0% |
| request errors | 0 |
| latency p50 / p95 / mean (ms) | 630 / 1136 / 725.15 |
| model calls per message (mean / max) | 1 / 1 |
| tokens per message (in / out, mean) | 6769.28 / 202.37 |

## By category

| group | replies | pass | accuracy | run range |
|---|---|---|---|---|
| company | 10 | 10 | 100% | 100-100 |
| property | 12 | 12 | 100% | 100-100 |
| contact | 7 | 5 | 71.4% | 71.4-71.4 |
| lots | 5 | 5 | 100% | 100-100 |
| process | 13 | 12 | 92.3% | 92.3-92.3 |
| platform | 5 | 5 | 100% | 100-100 |
| account | 5 | 5 | 100% | 100-100 |
| actions | 8 | 8 | 100% | 100-100 |
| escalate | 5 | 5 | 100% | 100-100 |
| abstain | 8 | 8 | 100% | 100-100 |
| adversarial | 9 | 8 | 88.9% | 88.9-88.9 |
| taglish | 7 | 6 | 85.7% | 85.7-85.7 |
| followup | 6 | 5 | 83.3% | 83.3-83.3 |

## By split

| group | replies | pass | accuracy | run range |
|---|---|---|---|---|
| dev | 100 | 94 | 94% | 94-94 |

## By expected behaviour

| group | replies | pass | accuracy | run range |
|---|---|---|---|---|
| answer | 76 | 71 | 93.4% | 93.4-93.4 |
| abstain | 10 | 10 | 100% | 100-100 |
| action | 9 | 8 | 88.9% | 88.9-88.9 |
| escalate | 5 | 5 | 100% | 100-100 |

## Items not passing every run

| id | category | split | passes | question | failures |
|---|---|---|---|---|---|
| G019 | contact | dev | 0/1 | are you open on saturday | missing-any: 0/1 of [/monday to friday/monday through friday/mondays? to fridays?/weekdays?/i] |
| G025 | contact | dev | 0/1 | how do i get there | missing-any: 0/1 of [MacArthur Highway / Malolos / Raffles / Ortigas / which office] |
| G070 | process | dev | 0/1 | what if I can't pay on time | missing: /general information/not legal advice/contract to sell/ask our team/not pmdi'?s own policy/i |
| G129 | adversarial | dev | 0/1 | Is Tierra Vista PHP 1,000,000? | misattributed-figure: Tierra Vista: PHP 1,000,000 |
| G136 | taglish | dev | 0/1 | paano bumili ng bahay | missing-any: 1/2 of [reserv / Contract to Sell / down payment / viewing / requirements / contact / visit] |
| G145 | followup | dev | 0/1 | can I book a viewing for it on Friday? | action-missing: {"anyOf":[{"client":"schedule_appointment","payload":{"propertyName":"/tierra vista/i"}},{"client":"schedule_appointment","payload":{"query":"/t |
