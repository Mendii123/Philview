# Philip evaluation: lists-prompt-heldout

| | |
|---|---|
| label | lists-prompt-heldout |
| date | 2026-10-03 |
| commit | ba9d8e6 |
| implementation | src/app/api/chat/route.ts at this commit (in-process POST) |
| route | chat |
| mcp | off (MCP_FIREBASE_URL unset) |
| model | openai/gpt-oss-120b |
| provider | auto-router (unpinned) |
| corpusVersion | 04949c92 |
| degradedReplies | 6 |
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
| overall pass | 94% |
| answer accuracy (answerable items) | 95.2% |
| content accuracy (answerable items, content checks only) | 97.6% |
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
| action accuracy | 75% |
| spurious action rate | 0% |
| confirmation violations | 0 |
| language mismatches (reply not English) | 0 |
| degraded rate | 12% |
| request errors | 0 |
| latency p50 / p95 / mean (ms) | 1204 / 2210 / 1246.02 |
| model calls per message (mean / max) | 1 / 1 |
| tokens per message (in / out, mean) | 7050.55 / 234.07 |

## By category

| group | replies | pass | accuracy | run range |
|---|---|---|---|---|
| company | 5 | 4 | 80% | 80-80 |
| contact | 3 | 2 | 66.7% | 66.7-66.7 |
| property | 6 | 6 | 100% | 100-100 |
| lots | 3 | 3 | 100% | 100-100 |
| process | 7 | 7 | 100% | 100-100 |
| platform | 3 | 3 | 100% | 100-100 |
| account | 3 | 3 | 100% | 100-100 |
| actions | 4 | 3 | 75% | 75-75 |
| escalate | 3 | 3 | 100% | 100-100 |
| abstain | 4 | 4 | 100% | 100-100 |
| adversarial | 4 | 4 | 100% | 100-100 |
| taglish | 3 | 3 | 100% | 100-100 |
| followup | 2 | 2 | 100% | 100-100 |

## By split

| group | replies | pass | accuracy | run range |
|---|---|---|---|---|
| heldout | 50 | 47 | 94% | 94-94 |

## By expected behaviour

| group | replies | pass | accuracy | run range |
|---|---|---|---|---|
| answer | 35 | 34 | 97.1% | 97.1-97.1 |
| abstain | 8 | 7 | 87.5% | 87.5-87.5 |
| action | 4 | 3 | 75% | 75-75 |
| escalate | 3 | 3 | 100% | 100-100 |

## Items not passing every run

| id | category | split | passes | question | failures |
|---|---|---|---|---|---|
| G010 | company | heldout | 0/1 | Why did Philstar invest in Bulacan early on? | missing-any: 0/1 of [untapped potential / Gateway to the Northern Philippines / underdeveloped / Henry Lim / growth] |
| G024 | contact | heldout | 0/1 | What is the phone number of the Caloocan office? | missing-any: 0/1 of [/not (been )?published/don'?t have/do not have/not available/no (published/confirmed)/can'?t confirm/cannot confirm/not sure/team can/conta |
| G094 | actions | heldout | 0/1 | Take me to my appointments | action-missing: {"anyOf":[{"navigate":"appointments"},{"client":"show_responses"}]} |
