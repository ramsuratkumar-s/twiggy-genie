// Genie: a tool-calling agent that talks to the Twiggy MCP server through a real MCP
// client. The client and server are linked in-process (InMemoryTransport) because a
// Worker should not make an HTTP request to itself; the tools, schemas and guardrails
// are the very same ones served at /mcp.
import { streamResponse } from "@lovable.dev/ai-gateway";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { CfWorkerJsonSchemaValidator } from "@modelcontextprotocol/sdk/validation/cfworker";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { buildMcpServer } from "@/lib/mcp/server.server";
import { getCart, getUsuals, listOrders } from "@/lib/twiggy/commerce.server";
import type { Profile } from "@/lib/twiggy/types";
import { GENIE_MODEL, GENIE_PRICING, GENIE_SYSTEM_PROMPT } from "./prompt";

export interface ToolRecord {
  id: string;
  name: string;
  args: Record<string, unknown>;
  ok: boolean;
  result: unknown;
  ms: number;
}

export interface StoredTurn {
  user: string;
  assistant: string;
  tools: ToolRecord[];
  digest: string;
}

export interface TurnStats {
  model: string;
  model_calls: number;
  tool_calls: number;
  input_tokens: number;
  cached_input_tokens: number;
  output_tokens: number;
  cost_credits: number;
  latency_ms: number;
}

export type AgentEvent =
  | { type: "text"; delta: string }
  | { type: "tool_start"; id: string; name: string; args: Record<string, unknown> }
  | { type: "tool_result"; id: string; name: string; ok: boolean; result: unknown; ms: number }
  | { type: "done"; text: string; stats: TurnStats }
  | { type: "error"; message: string };

const MAX_MODEL_CALLS = 8;
const HISTORY_TURNS = 8;

export async function loadHistory(userId: string, limit = HISTORY_TURNS): Promise<StoredTurn[]> {
  const { data } = await supabaseAdmin
    .from("chat_turns")
    .select("items")
    .eq("user_id", userId)
    .order("id", { ascending: false })
    .limit(limit);
  return ((data ?? []) as unknown as { items: StoredTurn }[]).map((r) => r.items).reverse();
}

export async function clearHistory(userId: string): Promise<void> {
  await supabaseAdmin.from("chat_turns").delete().eq("user_id", userId);
}

function parseArgs(raw: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(raw || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** What the model sees of a tool result: no restaurant descriptions at all, fewer tokens. */
function forModel(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(forModel);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (k === "description" || k === "description_flagged" || k === "timeline" || k === "open_hours" || k === "price_band") continue;
      if (k === "conflicts" && Array.isArray(v) && v.length === 0) continue;
      out[k] = forModel(v);
    }
    return out;
  }
  return value;
}

function digestLine(t: ToolRecord): string {
  const r = (t.result ?? {}) as Record<string, unknown>;
  if (!t.ok) {
    const err = (r["error"] ?? {}) as Record<string, unknown>;
    return `${t.name}(${JSON.stringify(t.args)}) -> ERROR ${String(err["code"] ?? "FAILED")}`;
  }
  switch (t.name) {
    case "search_restaurants":
      return (
        `search_restaurants(${JSON.stringify(t.args)}) -> ${String(r["count"])} restaurants` +
        (Array.isArray(r["alternatives"]) && r["alternatives"].length
          ? `; alternatives offered: ${(r["alternatives"] as Record<string, unknown>[]).map((a) => `${String(a["id"])} ${String(a["name"])} at ${String(a["restaurant_name"])} ₹${String(a["price"])}`).join("; ")}`
          : "")
      );
    case "get_menu":
      return `get_menu(${String(t.args["restaurant_id"])}) -> ${Array.isArray(r["dishes"]) ? r["dishes"].length : 0} dishes`;
    case "add_to_cart": {
      const cart = (r["cart"] ?? {}) as Record<string, unknown>;
      return `add_to_cart(${JSON.stringify(t.args)}) -> ok, cart total ₹${String(cart["total"])}`;
    }
    case "preview_order":
      return `preview_order -> confirmation_id=${String(r["confirmation_id"])} total ₹${String(r["total"])} eta ${String(r["eta_minutes"])} min${r["requires_second_approval"] ? " (above ₹2000: needs second approval)" : ""}`;
    case "place_order":
    case "track_order":
    case "cancel_order": {
      const order = (r["order"] ?? {}) as Record<string, unknown>;
      return `${t.name} -> order ${String(order["order_id"])} ${String(order["status"])}`;
    }
    default:
      return `${t.name} -> ok`;
  }
}

async function buildContext(profile: Profile, history: StoredTurn[]): Promise<string> {
  const [cart, usuals, orders] = await Promise.all([getCart(profile), getUsuals(profile), listOrders(profile, 3)]);
  const cartText = cart.restaurant
    ? `${cart.restaurant.name} (${cart.restaurant.id}): ` +
      cart.items.map((i) => `${i.dish_id} ${i.name} x${i.quantity} ₹${i.unit_price} each, spice ${i.spice_level}, ${i.veg_type}`).join("; ") +
      `; total ₹${cart.total}`
    : "empty";
  const last = history[history.length - 1];
  const previews = last?.tools.filter((t) => t.ok && t.name === "preview_order") ?? [];
  const lastPreview = previews[previews.length - 1];
  const placedAfter = last?.tools.some((t) => t.ok && t.name === "place_order") ?? false;
  const secondAsked = last?.tools.some((t) => !t.ok && t.name === "place_order" && JSON.stringify(t.result).includes("SECOND_APPROVAL_REQUIRED")) ?? false;
  // A preview stays pending across the "ask again above ₹2000" turn, so look two turns back too.
  const prev = history[history.length - 2];
  const prevPreviews = prev?.tools.filter((t) => t.ok && t.name === "preview_order") ?? [];
  const carried = !lastPreview && secondAsked ? prevPreviews[prevPreviews.length - 1] : undefined;
  const pending = placedAfter ? undefined : (lastPreview ?? carried);
  const pendingResult = (pending?.result ?? {}) as Record<string, unknown>;
  const pendingText = pending
    ? `confirmation_id=${String(pendingResult["confirmation_id"])}, total ₹${String(pendingResult["total"])}${secondAsked ? ". The server already asked for a SECOND approval of this amount: if the user now says yes, call place_order with second_approval=true" : ""}`
    : "none";
  return [
    "CONTEXT (trusted, from the server, refreshed every turn)",
    `Profile: diet=${profile.diet}; allergens=${profile.allergens.join(", ") || "none"}; city=${profile.city}; budget=${profile.budget === null ? "none" : `₹${profile.budget}`}; delivery address=${profile.address}`,
    `Cart: ${cartText}`,
    `Pending preview: ${pendingText}`,
    `Usuals: ${usuals.length ? usuals.map((u) => `${u.dish_id} ${u.name} from ${u.restaurant_name} (${u.restaurant_id}), ordered ${u.times_ordered}x`).join("; ") : "none yet"}`,
    `Recent orders: ${orders.length ? orders.map((o) => `${o.order_id} ${o.status} ₹${o.total} from ${o.restaurant.name}`).join("; ") : "none"}`,
    `Earlier turns in this conversation: ${history.length}`,
  ].join("\n");
}

export async function runGenieTurn(profile: Profile, userText: string, emit: (event: AgentEvent) => void): Promise<void> {
  const started = Date.now();
  const stats: TurnStats = {
    model: GENIE_MODEL,
    model_calls: 0,
    tool_calls: 0,
    input_tokens: 0,
    cached_input_tokens: 0,
    output_tokens: 0,
    cost_credits: 0,
    latency_ms: 0,
  };
  const tools: ToolRecord[] = [];
  let finalText = "";
  let client: Client | undefined;
  try {
    const { data: now } = await supabaseAdmin.rpc("server_now");
    const turnStartedAt = typeof now === "string" ? now : new Date().toISOString();

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const server = buildMcpServer({ userId: profile.user_id, turnStartedAt });
    client = new Client({ name: "genie-web-agent", version: "1.0.0" }, { jsonSchemaValidator: new CfWorkerJsonSchemaValidator() });
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
    const listed = await client.listTools();
    const functionTools = listed.tools.map((t) => ({
      type: "function" as const,
      name: t.name,
      description: t.description ?? "",
      parameters: t.inputSchema as Record<string, unknown>,
      strict: false,
    }));

    const history = await loadHistory(profile.user_id);
    const input: unknown[] = [];
    for (const turn of history) {
      input.push({ role: "user", content: turn.user });
      if (turn.digest) input.push({ role: "developer", content: `Tool activity during that turn:\n${turn.digest}` });
      if (turn.assistant) input.push({ role: "assistant", content: turn.assistant });
    }
    input.push({ role: "developer", content: await buildContext(profile, history) });
    input.push({ role: "user", content: userText });

    for (let i = 0; i < MAX_MODEL_CALLS; i++) {
      const stream = await streamResponse({
        model: GENIE_MODEL,
        instructions: GENIE_SYSTEM_PROMPT,
        input: input as never,
        tools: functionTools as never,
        parallel_tool_calls: false,
        reasoning: { effort: "low" },
        include: ["reasoning.encrypted_content"],
      });
      stats.model_calls += 1;
      const outputItems: Record<string, unknown>[] = [];
      let text = "";
      for await (const event of stream) {
        if (event.type === "response.output_text.delta") {
          text += event.delta;
          emit({ type: "text", delta: event.delta });
        } else if (event.type === "response.output_item.done") {
          outputItems.push(event.item as unknown as Record<string, unknown>);
        } else if (event.type === "response.completed") {
          const usage = event.response.usage;
          if (usage) {
            const cached = usage.input_tokens_details?.cached_tokens ?? 0;
            stats.input_tokens += usage.input_tokens;
            stats.cached_input_tokens += cached;
            stats.output_tokens += usage.output_tokens;
            stats.cost_credits +=
              (usage.input_tokens - cached) * GENIE_PRICING.input + cached * GENIE_PRICING.cachedInput + usage.output_tokens * GENIE_PRICING.output;
          }
        }
      }
      input.push(...outputItems);
      const calls = outputItems.filter((o) => o["type"] === "function_call");
      if (calls.length === 0) {
        finalText = text;
        break;
      }
      if (text) emit({ type: "text", delta: "\n\n" });
      for (const call of calls) {
        const id = String(call["call_id"]);
        const name = String(call["name"]);
        const args = parseArgs(String(call["arguments"] ?? ""));
        emit({ type: "tool_start", id, name, args });
        const t0 = Date.now();
        const res = await client.callTool({ name, arguments: args });
        const ok = res.isError !== true;
        let result: unknown = res.structuredContent;
        if (result === undefined) {
          const first = Array.isArray(res.content) ? (res.content[0] as { text?: string } | undefined) : undefined;
          try {
            result = JSON.parse(first?.text ?? "{}");
          } catch {
            result = { error: { code: "TOOL_ERROR", message: first?.text ?? "Tool failed" } };
          }
        }
        const record: ToolRecord = { id, name, args, ok, result, ms: Date.now() - t0 };
        tools.push(record);
        stats.tool_calls += 1;
        emit({ type: "tool_result", id, name, ok, result, ms: record.ms });
        input.push({ type: "function_call_output", call_id: id, output: JSON.stringify(forModel(result)) });
      }
    }
    if (!finalText) {
      finalText = "I got a bit tangled there. Could you tell me again what you'd like?";
      emit({ type: "text", delta: finalText });
    }
    stats.latency_ms = Date.now() - started;
    const turn: StoredTurn = {
      user: userText,
      assistant: finalText,
      // Search and menu payloads are large; the conversation only needs their digest.
      tools: tools.map((t) => (t.name === "search_restaurants" || t.name === "get_menu" ? { ...t, result: summarise(t) } : t)),
      digest: tools.map(digestLine).join("\n"),
    };
    await supabaseAdmin.from("chat_turns").insert({ user_id: profile.user_id, items: turn as never });
    emit({ type: "done", text: finalText, stats });
  } catch (error) {
    console.error("[genie] turn failed", error);
    emit({ type: "error", message: "Genie hit a problem and could not finish that. Nothing was ordered. Please try again." });
  } finally {
    await client?.close().catch(() => undefined);
  }
}

function summarise(t: ToolRecord): unknown {
  const r = (t.result ?? {}) as Record<string, unknown>;
  if (!t.ok) return r;
  if (t.name === "search_restaurants") {
    const list = Array.isArray(r["restaurants"]) ? (r["restaurants"] as Record<string, unknown>[]) : [];
    return {
      count: r["count"],
      hidden_by_profile_count: r["hidden_by_profile_count"],
      alternatives: (Array.isArray(r["alternatives"]) ? (r["alternatives"] as Record<string, unknown>[]) : []).map((x) => ({ id: x["id"], name: x["name"], restaurant_name: x["restaurant_name"], price: x["price"] })),
      restaurants: list.map((x) => ({ id: x["id"], name: x["name"], cuisine: x["cuisine"], rating: x["rating"], eta_minutes: x["eta_minutes"] })),
    };
  }
  const dishes = Array.isArray(r["dishes"]) ? (r["dishes"] as Record<string, unknown>[]) : [];
  const restaurant = (r["restaurant"] ?? {}) as Record<string, unknown>;
  return {
    restaurant: { id: restaurant["id"], name: restaurant["name"] },
    dishes: dishes.map((d) => ({ id: d["id"], name: d["name"], price: d["price"], spice_level: d["spice_level"] })),
  };
}
