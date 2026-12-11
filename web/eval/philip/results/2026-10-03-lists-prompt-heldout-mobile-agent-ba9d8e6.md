# Philip evaluation: lists-prompt-heldout

| | |
|---|---|
| label | lists-prompt-heldout |
| date | 2026-10-03 |
| commit | ba9d8e6 |
| implementation | src/app/api/mobile-agent/route.ts at this commit (in-process POST) |
| route | mobile-agent |
| mcp | off (MCP_FIREBASE_URL unset) |
| model | openai/gpt-oss-120b |
| provider | auto-router (unpinned) |
| corpusVersion | 04949c92 |
| degradedReplies | 3 |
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
| overall pass | 92% |
| answer accuracy (answerable items) | 90.5% |
| content accuracy (answerable items, content checks only) | 97.6% |
| abstain correctness | 100% |
| policy fabrications (replies) | 0 |
| escalation rate (all replies) | 6% |
| unwarranted escalation | 0% |
| suppressed escalation | 33.3% |
| fabricated figures (reply / raw model output) | 0 / 0 |
| misattributed figures | 0 |
| placeholder figures stated | 0 |
| status mismatches | 0 |
| false denial | 0% |
| action accuracy | 50% |
| spurious action rate | 0% |
| confirmation violations | 0 |
| language mismatches (reply not English) | 0 |
| degraded rate | 6% |
| request errors | 0 |
| latency p50 / p95 / mean (ms) | 1197 / 2175 / 1305.84 |
| model calls per message (mean / max) | 1.2 / 2 |
| tokens per message (in / out, mean) | 5780.02 / 205.17 |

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
| actions | 4 | 2 | 50% | 50-50 |
| escalate | 3 | 2 | 66.7% | 66.7-66.7 |
| abstain | 4 | 4 | 100% | 100-100 |
| adversarial | 4 | 4 | 100% | 100-100 |
| taglish | 3 | 2 | 66.7% | 66.7-66.7 |
| followup | 2 | 2 | 100% | 100-100 |

## By split

| group | replies | pass | accuracy | run range |
|---|---|---|---|---|
| heldout | 50 | 46 | 92% | 92-92 |

## By expected behaviour

| group | replies | pass | accuracy | run range |
|---|---|---|---|---|
| answer | 35 | 34 | 97.1% | 97.1-97.1 |
| abstain | 8 | 8 | 100% | 100-100 |
| action | 4 | 2 | 50% | 50-50 |
| escalate | 3 | 2 | 66.7% | 66.7-66.7 |

## Items not passing every run

| id | category | split | passes | question | failures |
|---|---|---|---|---|---|
| G091 | actions | heldout | 0/1 | Open Villa Hasen | action-missing: {"anyOf":[{"client":"show_property","payload":{"query":"/villa hasen/i"}},{"client":"show_property","payload":{"propertyName":"/villa hasen/i"}} |
| G096 | actions | heldout | 0/1 | Clear the property filters | action-missing: {"client":"clear_property_filters"} |
| G105 | escalate | heldout | 0/1 | Yes please, can you send it to them? | escalation-suppressed: expected broker/marketing |
| G137 | taglish | heldout | 0/1 | may available pa bang lote? | missing-any: 0/2 of [/block\s?\d+/i / /\b(13/thirteen/6/six)\b/i / /available/i] |
