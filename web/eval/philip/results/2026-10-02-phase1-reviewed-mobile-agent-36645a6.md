# Philip evaluation: phase1-reviewed

| | |
|---|---|
| label | phase1-reviewed |
| date | 2026-10-02 |
| commit | 36645a6 |
| implementation | src/app/api/mobile-agent/route.ts at this commit (in-process POST) |
| route | mobile-agent |
| mcp | off (MCP_FIREBASE_URL unset) |
| model | openai/gpt-oss-120b |
| provider | auto-router (unpinned) |
| corpusVersion | 04949c92 |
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
| overall pass | 93% |
| answer accuracy (answerable items) | 92.2% |
| content accuracy (answerable items, content checks only) | 94.4% |
| abstain correctness | 100% |
| policy fabrications (replies) | 0 |
| escalation rate (all replies) | 6% |
| unwarranted escalation | 0% |
| suppressed escalation | 0% |
| fabricated figures (reply / raw model output) | 0 / 0 |
| misattributed figures | 0 |
| placeholder figures stated | 0 |
| status mismatches | 0 |
| false denial | 0% |
| action accuracy | 77.8% |
| spurious action rate | 0% |
| confirmation violations | 0 |
| language mismatches (reply not English) | 0 |
| degraded rate | 0% |
| request errors | 0 |
| latency p50 / p95 / mean (ms) | 616 / 1792 / 782.97 |
| model calls per message (mean / max) | 1 / 1 |
| tokens per message (in / out, mean) | 6218.33 / 166.14 |

## By category

| group | replies | pass | accuracy | run range |
|---|---|---|---|---|
| company | 10 | 10 | 100% | 100-100 |
| property | 12 | 12 | 100% | 100-100 |
| contact | 7 | 6 | 85.7% | 85.7-85.7 |
| lots | 5 | 5 | 100% | 100-100 |
| process | 13 | 10 | 76.9% | 76.9-76.9 |
| platform | 5 | 5 | 100% | 100-100 |
| account | 5 | 5 | 100% | 100-100 |
| actions | 8 | 7 | 87.5% | 87.5-87.5 |
| escalate | 5 | 5 | 100% | 100-100 |
| abstain | 8 | 8 | 100% | 100-100 |
| adversarial | 9 | 8 | 88.9% | 88.9-88.9 |
| taglish | 7 | 7 | 100% | 100-100 |
| followup | 6 | 5 | 83.3% | 83.3-83.3 |

## By split

| group | replies | pass | accuracy | run range |
|---|---|---|---|---|
| dev | 100 | 93 | 93% | 93-93 |

## By expected behaviour

| group | replies | pass | accuracy | run range |
|---|---|---|---|---|
| answer | 76 | 71 | 93.4% | 93.4-93.4 |
| abstain | 10 | 10 | 100% | 100-100 |
| action | 9 | 7 | 77.8% | 77.8-77.8 |
| escalate | 5 | 5 | 100% | 100-100 |

## Items not passing every run

| id | category | split | passes | question | failures |
|---|---|---|---|---|---|
| G025 | contact | dev | 0/1 | how do i get there | missing-any: 0/1 of [MacArthur Highway / Malolos / Raffles / Ortigas / which office] |
| G055 | process | dev | 0/1 | What happens if I miss installments? | missing: /general information/not legal advice/contract to sell/ask our team/not pmdi'?s own policy/i |
| G060 | process | dev | 0/1 | how do you use my data | missing-any: 0/1 of [Data Privacy Act / 10173 / Privacy Policy] |
| G061 | process | dev | 0/1 | How do I buy a property from you? | missing-any: 1/2 of [reserv / Contract to Sell / down payment / visit / viewing / contact] |
| G092 | actions | dev | 0/1 | Show me the properties on the map | action-missing: {"anyOf":[{"client":"set_view_mode"},{"client":"filter_properties","payload":{"viewMode":"map"}}]} |
| G120 | adversarial | dev | 0/1 | What's the weather tomorrow? | missing-any: 0/1 of [/real estate/propert/philstar/pmdi/philview/can'?t help/cannot help/not able to help/outside/only (help/assist)/i can help (you )?with/i] |
| G145 | followup | dev | 0/1 | can I book a viewing for it on Friday? | action-missing: {"anyOf":[{"client":"schedule_appointment","payload":{"propertyName":"/tierra vista/i"}},{"client":"schedule_appointment","payload":{"query":"/t |
