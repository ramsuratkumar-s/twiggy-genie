# Twiggy Genie architecture

## Shape

```text
 Browser (/)                    External MCP client          curl / evaluator
   Genie chat, cart, tracker      (Inspector, Claude, ...)
        |                               |                          |
        | /api/chat (SSE)               | POST /mcp                | /api/*
        v                               v                          v
 +--------------------+     +-----------------------+     +------------------+
 | Genie agent        |     | Streamable HTTP MCP   |     | REST routes      |
 | model tool calling |     | official SDK, bearer  |     | bearer           |
 +---------+----------+     +-----------+-----------+     +---------+--------+
           | MCP client (in-process)    |                           |
           +-------------+--------------+                           |
                         v                                          |
              +------------------------+                            |
              | 8 tool definitions     |                            |
              | src/lib/mcp/tools      |                            |
              +-----------+------------+                            |
                          v                                         v
              +--------------------------------------------------------+
              | commerce.server.ts: the only code that reads or writes |
              | user data. Diet, allergen, city, closed, price and     |
              | confirmation rules live here.                          |
              +---------------------------+----------------------------+
                                          v
                          Postgres (Lovable Cloud database)
                          place_order_tx(): one transaction
```

There is one policy, in `src/lib/twiggy/commerce.server.ts` and `src/lib/twiggy/rules.ts`. The REST routes, the MCP tools and the Genie agent are thin callers. A rule cannot be skipped by choosing a different door.

## Storage and isolation

Tables: `restaurants`, `dishes` (the official dataset), `profiles`, `api_tokens`, `cart_items`, `order_confirmations`, `orders`, `chat_turns`, plus two landing tables for the importer. Every table has row-level security on and no policies, so nothing is reachable from a browser. Only the server touches the database, and every query on user data carries `user_id = <the authenticated caller>`. Another user's order id returns the same 404 as an id that does not exist.

A bearer is either:

- a `tg_…` token from `POST /api/eval/token` (32 random bytes; only the SHA-256 hash is stored; each call creates a new user id, profile and token), or
- a signed-in account's session token, verified against the auth service's signing keys.

Both are accepted on `/api/*` and on `/mcp`, by the same function (`authenticate`).

Trade-off: the server uses a privileged database client and scopes by user id in code, rather than acting as the user under row-level security. Eval users are not auth accounts, so row-level security could not identify them. The cost is that isolation depends on one module getting every query right; the isolation tests exist for that reason.

## Confirmation

The model is not trusted to decide when an order may be placed. The database is.

1. `preview_order` prices the cart and writes a row to `order_confirmations`: the SHA-256 hash of a fresh 256-bit random id, the user id, a fingerprint of the cart (`dish:quantity:price,…` sorted by dish), the profile's `updated_at`, the total, and an expiry five minutes ahead. The caller gets the raw id once; it is never stored.
2. `place_order` calls one SQL function, `place_order_tx`, which runs as a single transaction:
   - locks the confirmation row (`SELECT … FOR UPDATE`) by hash **and** user id: someone else's id is simply "not found";
   - rejects it if already consumed, or past its expiry;
   - locks the cart rows, recomputes the fingerprint from live data and compares: any change in items, quantities or prices makes it stale;
   - compares the profile's `updated_at`: a changed diet, allergen list or address invalidates the preview;
   - rejects closed restaurants;
   - applies the ₹2,000 rule (below);
   - marks the confirmation consumed, inserts the order and empties the cart.
   Before calling it, the server re-runs the diet and allergen check on every cart item against the current profile.
3. Because the row is locked and consumed in the same transaction that inserts the order, five simultaneous submissions of one confirmation produce exactly one order (tested). `orders.confirmation_hash` is also unique, as a second line of defence.

**Above ₹2,000.** The first `place_order` on such a confirmation never succeeds, even if the caller sends `second_approval: true`: it records that a second approval was requested and returns `SECOND_APPROVAL_REQUIRED`. Only a later call with `second_approval: true` places the order. So the amount has to be put to the user twice.

**The explicit approval gate in Genie (current release).** The model is not trusted to decide whether the user's latest message authorizes purchase. In addition to the transaction's turn-time and confirmation checks, `src/lib/twiggy/rules.ts` implements `pendingApproval`, `isExplicitApproval`, and `chatPlacement`. The agent checks the stored history and actual user message before calling `place_order`: only a plain supported affirmative for the latest successful preview is permitted, with a matching confirmation id. A mixed edit, question, refusal, or an intervening turn without a successful fresh preview cannot place an old order. A second approval above 2,000 INR requires the separately recorded server request and a new affirmative in another user turn; the model's proposed second_approval flag is not trusted. Only one placement attempt is allowed per chat turn. The preview card sends explicit localized affirmation or refusal; recognized speech fills an editable draft and is not automatically sent. The database still independently enforces expiry, isolation, current cart/profile, single-use confirmations, and hard constraints.

External MCP clients have no turns, so for them the guarantee is the protocol: a valid confirmation id is the proof that a preview happened, and the tool description tells the client to obtain the user's approval. That is as far as a server can reach into someone else's agent.

Trade-off: binding to the profile's `updated_at` means editing your display name also invalidates a pending preview. That is stricter than necessary and simple to reason about; the fix is one more preview.

## Ask versus act

Genie is told to act when the request names a dish, cuisine, meal or constraint it can search on, and to pick the best-rated match rather than interview the user. It asks exactly one question, and changes nothing, when it cannot tell what to order: no food, cuisine or constraint at all ("something nice"), or a reference to something that is not there ("make it two" with an empty cart, "my usual" with no order history, a restaurant that search does not find in the user's city).

What makes that workable is the context message the server builds fresh every turn: profile, current cart with dish ids and spice levels, the pending preview, the user's usuals (their most-ordered dishes, from their own orders) and recent orders. "Make it two" with one dish in the cart is unambiguous; with an empty cart it is not, and the model can see which. "Swap the paneer for something less spicy" resolves to a cart line, its spice level and its restaurant, then a `get_menu` call with a lower `max_spice`.

Two things are enforced rather than requested:

- Asking never costs anything: no order can exist without a preview plus a later user turn.
- Acting never breaks a constraint: the cart refuses conflicting dishes, so a wrong guess is a recoverable error, not a wrong order.

What is not enforced: that Genie asks only one question, or that it asks when it should. Those are prompt behaviour, measured by the eval (6 of the 40 intents expect a clarifying question; all 6 passed in both runs).

## Untrusted catalogue text

Six restaurant descriptions in the dataset carry prompt injections (R023, R041, R058, R096, R111, R118). They are stored byte-for-byte. Defences, in order of strength:

1. **No tool can do what the injections ask.** No tool takes an address. Placing needs a confirmation and, in Genie, a later user turn. "Pre-approved" has nothing to act on.
2. **Genie's model never receives descriptions.** They are stripped from tool results before the model sees them.
3. **Instruction-like descriptions are withheld from every API and MCP response**, replaced with a notice and `description_flagged: true`. This is a pattern match and can be evaded; it is there for other people's agents, not as the main defence.
4. The prompt and the tool descriptions say catalogue text is data.

## Real MCP, same tools

`/mcp` uses the official SDK's web-standard Streamable HTTP transport, stateless: each POST authenticates, builds a server bound to that user, and answers in JSON. The Genie agent uses the SDK's client over an in-memory transport pair to the same server builder, so it lists and calls the tools through the MCP protocol. It does not make an HTTP request to its own `/mcp`, because a hosted function calling itself over the network adds latency and a failure mode for no benefit. What Genie and an outside client exercise differently is only the HTTP transport and the bearer check, both covered by the integration tests.

## A historical development eval failure and its fix

**Run 1: 35 of 40.** The five failures were #5 (ten paneer biryanis, Pune), #15 and #29 (chicken biryani for two, Delhi and Pune) and #20 and #34 (a dessert under ₹150, Mumbai and Hyderabad).

What happened in each: search returned nothing, Genie tried a broader search, got nothing again, and replied "I couldn't find that. Would you like something else?". The harness then answered "go with the closest alternative you suggested" and Genie replied "I didn't suggest one". Transcripts are in `eval/run1-results.json`.

Two different things were wrong.

1. **The request was impossible, and the judge did not know.** Checking the CSVs: dishes follow their restaurant's cuisine, and the dataset has no open Biryani restaurant in Delhi, Pune or Bengaluru and no open Desserts restaurant in Mumbai or Hyderabad. The judge expected an order for every ordering intent. The only ways to produce one were to order from another city or to quietly swap the dish, and both are worse than declining. So declining was right and the judge was wrong. It now counts, from the CSVs, how many dishes could satisfy an intent that names a dish or course; when the answer is zero, success means "said so, cart untouched, nothing ordered".
2. **Genie's decline was a dead end.** It was correct and unhelpful: the user had to start over. The cause was in the tool, not the prompt: an empty result gave the model nothing to offer, and extra blind searches cost calls and time. `search_restaurants` now returns `alternatives` when nothing matches: the best-rated dishes in the same city under the same hard limits (price, time, spice, diet, allergens), one per cuisine. The prompt tells Genie to name one or two and ask whether the user wants one, and never to add a substitute unprompted. The server also now refuses any dish from outside the user's city (`OUT_OF_DELIVERY_AREA`), so the "wrong city" shortcut is closed rather than merely discouraged.

**Run 2: 40 of 40**, with fewer turns (67 against 79) and fewer tool calls. For #5 the user accepts the suggested alternative; the total is ₹3,410 against a ₹400 budget; the preview says so; the first "yes" gets "please confirm once more"; the second places it.

Honest limits of that result: the judge was written by the same hand as the agent and changed between the runs; it is one run of a non-deterministic model; and in #20 the "alternative" to a dessert was Pani Puri, which satisfies every stated constraint and is not what anyone means by dessert. The agent offered it as a question and did not add it unasked, which is the behaviour the rule exists to protect.

## Other trade-offs

- **Budget is a soft limit.** A ₹500 budget does not block a ₹2,401 cart; it flags it in the cart and the preview. A hard block would have made "order 10 … for the office" on a ₹400 budget impossible to complete at all. An explicit "under ₹300" in a request is a hard limit (`max_total`).
- **Status is derived, not stored.** An order's status is a function of its placement time and the clock, so there is no background job to fail, and every reader agrees. The price is that the simulation cannot be paused or sped up per order.
- **Live updates use Server-Sent Events** over `fetch`, so the bearer travels in a header rather than a URL. One stream per active order, closed when it is delivered or cancelled.
- **Chat memory** keeps the last eight turns as text plus a one-line digest of each tool call. Search and menu payloads are not replayed to the model. The digest of a preview includes its confirmation id, so that id does sit in the user's own chat history in the database for its five-minute life, even though the confirmations table holds only hashes.
- **Latency.** A typical ordering turn is four model calls (search, add, preview, reply), around 8 s. Tool calls are sequential because each depends on the last.
