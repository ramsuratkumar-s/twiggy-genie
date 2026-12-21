<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- One policy module: all reads and writes of user data, and every diet, allergen, city, price and confirmation rule, live in `src/lib/twiggy/commerce.server.ts` and `src/lib/twiggy/rules.ts`. REST routes, MCP tools and the Genie agent only call it. Why: a rule must not be skippable by choosing another entry point.
- Tools are defined once in `src/lib/mcp/tools.server.ts` and registered by `buildMcpServer`; `/mcp` and the Genie agent both use that builder. Why: one schema and one behaviour for outside clients and for Genie.
- `/mcp` is a hand-written route on the official `@modelcontextprotocol/sdk` with the app's own bearer check, not `@lovable.dev/mcp-js`. Why: the eval token must work as a bearer on MCP, and that library only accepts OAuth tokens.
- Order placement goes through the `place_order_tx` database function only. Why: consuming a confirmation and creating the order must be one transaction.
- The server uses the privileged database client and filters by the authenticated user id; every table has row-level security on with no policies. Why: eval users are not auth accounts, and the browser must never reach these tables.
- External callers' routes stay at root paths (`/mcp`, `/api/eval/token`, `/api/*`). Why: the evaluator contract names them.
- Model calls go through `@lovable.dev/ai-gateway`; the model id and its price are constants in `src/lib/genie/prompt.ts`. Why: one place to change the model and keep reported cost in step.
- Integration tests live in `tests/integration` and run over HTTP against a running server (`bun run test:integration`); the eval harness is `scripts/eval.ts`. Why: they exercise the real routes, database and transaction.
