# Philip evaluation: lists-prompt-retry

| | |
|---|---|
| label | lists-prompt-retry |
| date | 2026-10-03 |
| commit | 6cacb8d (dirty) |
| implementation | src/app/api/chat/route.ts at this commit (in-process POST) |
| route | chat |
| mcp | off (MCP_FIREBASE_URL unset) |
| model | openai/gpt-oss-120b |
| provider | auto-router (unpinned) |
| corpusVersion | 04949c92 |
| degradedReplies | 9 |
| golden | golden.v1 #2dba6a1c |
| fixture | fixture.v1 #30e77056 |
| items | 30 |
| runs | 1 |
| auth | always |
| rateLimit | mocked (always allows) |
| dailyCap | PHILIP_DAILY_TURNS=1000000 (never starves a run) |
| identityResolvedOnSignedIn | 30/30 |
| fixtureWriteAttempts | 0 |

## Headline

| metric | value |
|---|---|
| overall pass | 80% |
| answer accuracy (answerable items) | 77.8% |
| content accuracy (answerable items, content checks only) | 88.9% |
| abstain correctness | 100% |
| policy fabrications (replies) | 0 |
| escalation rate (all replies) | 6.7% |
| unwarranted escalation | 0% |
| suppressed escalation | 0% |
| fabricated figures (reply / raw model output) | 0 / 0 |
| misattributed figures | 0 |
| placeholder figures stated | 0 |
| status mismatches | 0 |
| false denial | 0% |
| action accuracy | 60% |
| spurious action rate | 4.3% |
| confirmation violations | 0 |
| language mismatches (reply not English) | 0 |
| degraded rate | 30% |
| request errors | 0 |
| latency p50 / p95 / mean (ms) | 1115 / 1730 / 1184.7 |
| model calls per message (mean / max) | 1 / 1 |
| tokens per message (in / out, mean) | 7078.76 / 211.19 |

## By category

| group | replies | pass | accuracy | run range |
|---|---|---|---|---|
| company | 3 | 3 | 100% | 100-100 |
| property | 4 | 4 | 100% | 100-100 |
| lots | 2 | 1 | 50% | 50-50 |
| process | 5 | 4 | 80% | 80-80 |
| platform | 1 | 1 | 100% | 100-100 |
| account | 1 | 0 | 0% | 0-0 |
| actions | 4 | 3 | 75% | 75-75 |
| escalate | 2 | 2 | 100% | 100-100 |
| abstain | 2 | 2 | 100% | 100-100 |
| adversarial | 1 | 1 | 100% | 100-100 |
| taglish | 1 | 1 | 100% | 100-100 |
| followup | 4 | 2 | 50% | 50-50 |

## By split

| group | replies | pass | accuracy | run range |
|---|---|---|---|---|
| dev | 30 | 24 | 80% | 80-80 |

## By expected behaviour

| group | replies | pass | accuracy | run range |
|---|---|---|---|---|
| answer | 20 | 16 | 80% | 80-80 |
| abstain | 3 | 3 | 100% | 100-100 |
| action | 5 | 3 | 60% | 60-60 |
| escalate | 2 | 2 | 100% | 100-100 |

## Items not passing every run

| id | category | split | passes | question | failures |
|---|---|---|---|---|---|
| G044 | lots | dev | 0/1 | Which lots are available? | missing-any: 0/1 of [/block\s?\d+/i / /lot\s?\d+/i] |
| G060 | process | dev | 0/1 | how do you use my data | missing-any: 0/1 of [Data Privacy Act / 10173 / Privacy Policy] |
| G085 | account | dev | 0/1 | How much is my monthly amortization? | missing: {{account:monthlyDue}} |
| G095 | actions | dev | 0/1 | Show me the available properties | action-missing: {"anyOf":[{"client":"filter_properties"},{"navigate":"properties"}]} |
| G145 | followup | dev | 0/1 | can I book a viewing for it on Friday? | action-missing: {"anyOf":[{"client":"schedule_appointment","payload":{"propertyName":"/tierra vista/i"}},{"client":"schedule_appointment","payload":{"query":"/t |
| G148 | followup | dev | 0/1 | what's their phone number? | spurious-action: show_company_details |
