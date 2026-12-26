# Pre-submission checks (private dev server, simulated orders only)

| Check | Kind | Command | Result |
| --- | --- | --- | --- |
| Hinglish recommend, cart, preview, mixed edit, explicit yes, replay, two approvals above ₹2,000 | **Real model** | `bun scripts/smoke-hinglish.ts` | 9/9 checks, 0.062 credits ([log](smoke-hinglish.md)). The first attempt used a ₹300 limit: the server refused two plates and 2 checks failed for that reason ([log](smoke-hinglish-run1.md)) |
| Eight MCP tools (initialize, list, schemas, preview, confirm), budget, allergy and diet, isolation, injection | Real HTTP server and database, official MCP client, no model | `bun run test:integration` | 49/49 |
| Chat approval gate (part of the 49) | **Scripted model**, real tools and database | same | 15/15 |
| Unit rules | No server | `bun run test` | 22/22 |

The 40-intent evaluation was not rerun; `summary.md` is from before the chat approval gate and language changes.
| Tamil on a 390px screen (welcome, home, cart, confirm, tracker, chat), language and guest session after reload, editable voice draft with nothing sent, unsupported-mic and read-aloud fallbacks | Real browser (headless Chromium); **stubbed** speech recogniser, no real microphone or voices | `python3 scripts/check-tamil-voice.py` | passed, no horizontal overflow. Afterwards the app name was found clipped in the header and the Tamil tracker step labels broke mid-word; both were then adjusted |

Not tested: a physical microphone, audible speech, a published site, native-speaker review.
