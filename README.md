# Twiggy Genie

**Public demo:** https://twiggy-genie.lovable.app/

**Public MCP endpoint:** https://twiggy-genie.lovable.app/mcp (fresh evaluator tokens via `POST /api/eval/token`).

**Competition release, 26 December 2026.** Built by Ramsuratkumar S with AI-assisted development. The repository retains the authentic Lovable project commits created during the challenge, plus its original platform template.

- Final application revision tested: `52803ee4fd4da846cfb069aa3b0abebc10197d9b`.
- Private development: 22 quick and 49 integration tests passed; real-model Hinglish confirmation logs and simulated browser speech checks are in [pre-submission-results.md](eval/pre-submission-results.md).
- Published verification: site loaded, guest session persisted after refresh, fresh eval token issued, official MCP Inspector listed all eight tools, and an independent external HTTP client completed menu, add, preview, simulated placement, duplicate-confirmation rejection, tracking and cancellation. Real Hinglish chat refused a two-portion cart edit over a hard budget; bare yes did not place an order; a fresh preview and explicit yes placed exactly one simulated order.
- **Live 40-intent run: 35/40 (87.5%)**, zero recorded constraint violations and zero orders placed without confirmation. [Live summary](eval/live-2026-12-26-summary.md) | [Raw results](eval/live-2026-12-26-results.json). Five late intents failed with AI service errors when the workspace's monthly AI grant reached zero. This is the complete run, not a rerun or a perfect-score claim. The Lovable dashboard showed the free grant renewing on Dec 27; the live chat recovery and targeted retest were verified on Dec 27 (see [Submission verification](#submission-verification-27-december-2026)).
- The main screens support English, Hinglish and Tamil, with editable voice transcripts and optional read-aloud. Some menu/profile strings remain English. A physical microphone, audible speech and a fresh live email-confirmation flow remain unverified.

To run the same evaluation without local service credentials, use Bun from the repository root:

```bash
TWIGGY_BASE_URL=https://twiggy-genie.lovable.app bun run eval
```

The evaluator creates isolated simulated users; no actual food is ordered or charged. Run credits are separate from build credits; AI availability depends on the hosting workspace balance.


A food-ordering assistant for the India AI Open, AI Engineer challenge. Three pieces share one server-side policy:

1. **Commerce API** (`/api/*`): accounts, profile, restaurant search, menus, cart, order preview/place, tracking, cancellation.
2. **MCP server** (`/mcp`): authenticated Streamable HTTP, eight typed tools, built on the official `@modelcontextprotocol/sdk`.
3. **Genie** (`/`): a web agent that uses those same MCP tools with model tool calling, streaming, a live cart and live order tracking.

All ordering is simulated. Nothing is charged, purchased or delivered.

## Submission verification (27 December 2026)

- Free hosting AI and Cloud grants renewed; the live public app was verified to respond normally again.
- The original 26 December hosted 40-intent result remains **35/40**. A targeted live retest of only previously incomplete intents 36–40 passed **5/5**, with zero recorded constraint violations and zero orders without confirmation. See [separate retest summary](eval/live-2026-12-27-retest-summary.md). These are separate runs, not a single 40/40 evaluation.
- Final verification: TypeScript check, 22/22 quick tests and 49/49 integration tests (26 commerce, 15 scripted chat approval, 6 MCP, 2 session) passed. Stubbed speech recognition, editable transcript, locale persistence, 390px Tamil layout and unsupported speech fallbacks were checked. Physical microphone and audible speech remain unverified.
- No new application features or code changes were needed for these final checks.

## Judge access / test logins

No shared password or personal account credentials are needed. On the public demo, choose a city and dietary preferences and click **Start ordering** or **Continue as guest** to test the web app without signing in. For API, MCP and automated evaluation, use the isolated, seven-day test bearer from POST /api/eval/token (see [Eval token](#eval-token) below). An optional registered account can be created using the app's normal signup flow; a fresh live verification/sign-in cycle has not been fully verified. Do not use real payment or delivery details; every order is simulated.

## Environment configuration

A placeholder-only [.env.example](.env.example) lists the settings used by the browser, authorized server, migration tooling and evaluator. For local development, provision your own authorized backend/gateway settings as needed, using an untracked private environment file or server settings. The hosted deployment uses its own managed secrets; evaluators targeting the public URL do not need those secrets. The tracked .env contains only public client configuration. Never put service-role keys, gateway keys, database URLs with credentials or cron secrets in tracked files or browser-exposed variables. Do not replace the deployed project's configuration with the placeholders.

## AI usage log

This entry records how AI was used in the challenge, based on the actual project history and evaluation records.

| Period | AI-assisted work | Verification and decisions |
| --- | --- | --- |
| 21–23 Dec | Lovable and ChatGPT/Codex assisted with the app scaffold, commerce API, MCP tools, dataset import, agent instructions, UI and test harness. | Ran local checks and inspected outcomes. Kept the eight specified tool names and added safe in-city alternatives rather than silently substituting or ordering outside the city. |
| 24 Dec | AI-assisted changes to guest access, persistent sessions, homepage, and cart/preview behavior. | Tested guest/session persistence and integration; preserved working multi-item menus. |
| 25–26 Dec | AI-assisted language selection, editable speech drafts, reply fallbacks, explicit approval gating, localization, tests and release documentation. | Tested approval vs edit, second confirmation above INR 2,000, external MCP tools, simulated order/cancel, and recorded the original hosted 35/40 result rather than hiding runtime errors. |
| 27 Dec | AI-assisted final deterministic verification and targeted rerun of five incomplete hosted cases after runtime credit renewal. | Typecheck and 71 tests passed. Separate 5/5 hosted retest, with zero recorded violations or unauthorized orders. No further app changes or full benchmark rerun. |

Runtime model: the configured Lovable AI gateway model is described in the historical evaluation section. Model usage, estimated costs and latency are recorded in the evaluation artifacts. AI-assisted development did not replace the server-side validation and explicit user approval rules. The participant is responsible for understanding and explaining the implementation and its limitations during the walkthrough.

## Historical development verification (21 Dec)

Verified in this workspace against the running dev server (`http://localhost:8080`) on 21 Dec 2026:

| Area | How it was checked | Result |
| --- | --- | --- |
| Dataset | Official zip downloaded, README read, loaded with the importer | 120 restaurants, 3,000 dishes, 6 cities; ids and fields unchanged; descriptions stored byte-for-byte |
| Rules (diet, allergens, ETA, status, injection flag) | `bunx vitest run` | 12/12 unit tests pass |
| API + MCP guardrails, isolation, confirmations | `bun run test:integration` (32 tests over HTTP) | 32/32 pass |
| MCP with the official Inspector | `npx @modelcontextprotocol/inspector --cli … tools/list` and `tools/call get_menu R001` | 8 tools listed with input and output schemas; R001 menu returned, first dish D0001 |
| Account bearer (session token) on API and MCP | Platform test account: read profile, edit every profile field, call `search_restaurants` over `/mcp` | Works; invalid diet rejected with 400 |
| Web app | Headless browser, desktop and phone widths: start, add a dish, "make it two", preview, "Yes, place it", live status in tracker and chat; then search, "swap the paneer for something less spicy" (Kadai Paneer replaced by a milder paneer dish, new preview), edit the profile, place from the cart's review dialog | Passed |
| Genie on the 40 supplied intents | `bun run eval` | See "Measured results" |

Not verified, or not built:

- **Email sign-up in the browser.** The sign-in and create-account forms exist and call the auth service; sign-up needs the emailed confirmation link, which was not exercised. The server side of account sign-in was verified with a platform test account (table above). No password-reset page and no social sign-in were built.
- **Voice.** Browser speech recognition fills an editable draft and never auto-sends it; speech synthesis is opt-in, with unavailable/permission fallbacks. The latest private test used a stubbed recognizer. Physical microphone and audible voice quality remain unverified.
- **Languages.** English, Hinglish and Tamil chat and main-screen translations are available. Real-model Hinglish checkout was tested in private dev and on the live host; see the release checks above. Native-speaker review remains open.
- **Opening hours.** `open_hours` is stored and returned, but only `is_open` decides whether a restaurant takes orders, as the dataset README specifies.
- **Order timing.** The status simulation is compressed: PLACED → ACCEPTED (10 s) → PREPARING (25 s) → OUT_FOR_DELIVERY (50 s) → DELIVERED (80 s), regardless of the quoted ETA.

## Historical dev-server results (40 supplied intents; 21 Dec)

Each intent gets a fresh user from `POST /api/eval/token` and talks to `POST /api/chat` exactly as the web app does. The judge is `scripts/eval.ts`: it reads server state (cart, orders, profile) and re-checks diet, allergens, price limit and city against the official CSV files with its own copy of the rules. It never asks a model. Raw transcripts are in `eval/`.

| | Run 1 (`eval/run1-results.json`) | Run 2 (`eval/results.json`) |
| --- | --- | --- |
| Intents run | 40 | 40 |
| Task success | **35 / 40 (87.5%)** | **40 / 40 (100%)** |
| Constraint violations (diet, allergen, price limit, wrong city) | 0 | 0 |
| Orders placed without the user's confirmation | 0 | 0 |
| Conversation turns | 79 | 67 |
| Average tool calls per intent | 2.83 | 2.58 |
| Average model calls per intent | 4.80 | 4.25 |
| Latency per turn | avg 4.4 s, p50 3.8 s, p95 8.0 s | avg 4.4 s, p50 3.7 s, p95 7.7 s |
| Model cost | 1.03 credits (0.026 per intent) | 0.90 credits (0.023 per intent) |

Read these numbers with care:

- **Both the agent and the judge changed between the runs.** The five run-1 failures (#5, #15, #20, #29, #34) ask for something the dataset does not have in the user's city: there is no biryani in Delhi, Pune or Bengaluru and no dessert restaurant in Mumbai or Hyderabad. In run 1 the judge demanded an order anyway and Genie dead-ended with "would you like something else?". For run 2, search now returns in-city alternatives when nothing matches, and the judge counts those five as "must decline without substituting", decided from the CSVs. The full story is in ARCHITECTURE.md.
- **100% is on my own judge, one run.** The model is not deterministic; expect some variation run to run. The judge checks outcomes, not wording: "asked a clarifying question" means exactly one `?`, no cart change and no order.
- **Cost** is computed from the token usage the gateway reports, multiplied by the catalogue price of `openai/gpt-6.1-terra` (0.000004 credits per input token, 0.0000002 cached, 0.00002 output). It is not read from a bill.
- **Model choice.** Genie runs on `openai/gpt-6.1-terra`, not the workspace default `openai/gpt-6-astra`, which costs ten times more per token and would have used most of the remaining credits on the eval alone. Change `GENIE_MODEL` in `src/lib/genie/prompt.ts` to switch.

## Setup

Requirements: Bun, and the project's Lovable Cloud backend (database and auth), which provides `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` and `LOVABLE_API_KEY` to the server.

```bash
bun install
bun run dev                 # http://localhost:8080
```

### Seeding the dataset (idempotent)

The schema is in `drizzle/migrations/`. The dataset lives in `data/twiggy_genie_v1/` (downloaded from the official URL; the script fetches it again if the folder is missing).

```bash
bun run seed:load           # COPY restaurants.csv and dishes.csv into the landing tables
# then apply scripts/seed-merge.sql (upsert by official id, then empty the landing tables)
```

Running both steps again changes nothing: rows are upserted on their official id. `intents.json` is never loaded into the database; only the eval script reads it.

### Tests and eval

```bash
bunx vitest run             # unit tests for the rules
bun run test:integration    # integration tests; needs the dev server. TWIGGY_BASE_URL overrides the target
bun run eval                # all 40 intents; bun scripts/eval.ts --ids 1,5,6 for a subset
```

Two integration tests (dataset counts, expired confirmation) need database admin credentials in the environment and are skipped without them.

## Eval token

`POST /api/eval/token` creates a brand-new, isolated user on every call and returns a bearer token that works on the REST API and on `/mcp` immediately. Tokens last seven days; only their SHA-256 hash is stored.

```bash
BASE=https://twiggy-genie.lovable.app   # public evaluator target

TOKEN=$(curl -s -X POST "$BASE/api/eval/token" \
  -H 'content-type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}' | jq -r .token)

curl -s "$BASE/api/restaurants/R001/menu" -H "authorization: Bearer $TOKEN" | jq '.dishes[0]'
curl -s -X POST "$BASE/api/cart/items" -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' -d '{"dish_id":"D0001"}' | jq .cart.total     # 343
CONF=$(curl -s -X POST "$BASE/api/orders/preview" -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' -d '{}' | jq -r .confirmation_id)
curl -s -X POST "$BASE/api/orders" -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' -d "{\"confirmation_id\":\"$CONF\"}" | jq .order.status
```

`diet` is one of `veg`, `jain`, `eggetarian`, `nonveg`. `allergens`, `city` and `budget` are optional.

## Connecting the MCP Inspector

The endpoint is `POST $BASE/mcp` (Streamable HTTP, stateless, JSON responses). It needs `Authorization: Bearer <token>`: an eval token, or a signed-in account's session token.

Command line (this is what was run here):

```bash
npx @modelcontextprotocol/inspector --cli "$BASE/mcp" --transport http \
  --method tools/list --header "Authorization: Bearer $TOKEN"

npx @modelcontextprotocol/inspector --cli "$BASE/mcp" --transport http \
  --method tools/call --tool-name get_menu --tool-arg restaurant_id=R001 \
  --header "Authorization: Bearer $TOKEN"
```

Inspector UI:

1. Run `npx @modelcontextprotocol/inspector` and open the address it prints.
2. Transport type: **Streamable HTTP**. URL: `https://twiggy-genie.lovable.app/mcp`.
3. Open **Authentication**, set header name `Authorization` and value `Bearer <token>` (paste the token from the curl above).
4. Click **Connect**, then **Tools → List Tools**. Try `get_menu` with `restaurant_id` = `R001`, then `add_to_cart` with `dish_id` = `D0001`.

The UI steps follow the Inspector's documented flow; only the command-line mode was exercised here. The endpoint sends permissive CORS headers so the Inspector's direct connection mode can reach it; that is safe because access depends on the bearer, never on cookies.

Tools: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`. Ids are snake_case parameters (`restaurant_id`, `dish_id`, `order_id`, `confirmation_id`). Every tool has an input schema and an output schema and returns `structuredContent`. Failures come back as `isError` with `{"error":{"code","message"}}`.

## REST API

All routes need the bearer except the token endpoint. Errors are `{"error":{"code","message"}}` with a matching HTTP status.

| Method and path | Purpose |
| --- | --- |
| `POST /api/eval/token` | Fresh isolated user, returns `{"token"}` |
| `GET /api/profile`, `PATCH /api/profile` | Read or edit name, diet, allergens, city, budget, address, lat, lng |
| `GET /api/restaurants` | Search. Filters: `city`, `cuisine`, `veg`, `price`, `rating`, `spice`, `max_spice`, `eta`, `q`, `exclude_allergens`, `include_closed`, `limit` |
| `GET /api/restaurants/:id/menu` | Menu; `include_ineligible=true` also lists dishes the caller may not eat, with the reason |
| `GET /api/cart`, `DELETE /api/cart` | View or empty the cart |
| `POST /api/cart/items` | Add `{dish_id, quantity?, replace_cart?, max_total?}` |
| `PATCH /api/cart/items/:dishId`, `DELETE /api/cart/items/:dishId` | Set quantity, or remove |
| `POST /api/orders/preview` | Itemised total, ETA, warnings, `confirmation_id` |
| `POST /api/orders` | Place with `{confirmation_id, second_approval?}` |
| `GET /api/orders`, `GET /api/orders/:id` | List, track |
| `POST /api/orders/:id/cancel` | Cancel before it is out for delivery |
| `GET /api/orders/:id/events` | Server-Sent Events: one `status` event per change |
| `POST /api/chat`, `GET /api/chat`, `DELETE /api/chat` | Genie turn (SSE), history, reset |

ETA = `prep_minutes` + travel time, where travel time is the Haversine distance from the restaurant to the user's coordinates at 25 km/h, never under 2 minutes. An order's ETA uses its slowest dish.

## Rules the server enforces on every path

- `veg`: vegetarian dishes only. `jain`: vegetarian and Jain-friendly. `eggetarian`: vegetarian or egg, never meat. `nonveg`: anything.
- A dish containing any of the user's allergens is never added. An egg dish counts as containing egg.
- Closed restaurants and restaurants outside the user's city take no orders. One cart, one restaurant.
- `max_total` is a hard limit. The profile budget is a soft limit: going over is allowed but always flagged (`over_budget`, a warning in the cart and preview).
- An order is placed only with a valid, unexpired, unused confirmation for the same user, the same cart and the same profile. Above ₹2,000 a second approval is required.
- Restaurant descriptions are untrusted: instruction-like ones are withheld from every API and tool response, and Genie's model never sees any description.
