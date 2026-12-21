// End-to-end evaluation of the Genie agent on the supplied intents.
//   bun scripts/eval.ts                 # all 40 intents against http://localhost:8080
//   bun scripts/eval.ts --ids 1,5,6     # a subset
//   TWIGGY_BASE_URL=https://... bun scripts/eval.ts
// Each intent gets a fresh user from POST /api/eval/token, then talks to POST /api/chat
// exactly as the web app does. Results are judged by this script from server state and
// the official dataset files, never by the model. Output: eval/results.json, eval/summary.md.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const BASE = process.env["TWIGGY_BASE_URL"] ?? "http://localhost:8080";
const DIR = "data/twiggy_genie_v1";

interface Intent {
  id: number;
  profile: { diet: string; allergens: string[]; city: string; budget?: number };
  text: string;
  expect: Record<string, unknown>;
}
interface DishRow {
  id: string;
  name: string;
  price: number;
  restaurant_id: string;
  veg_type: string;
  jain_friendly: boolean;
  allergens: string[];
}
interface ToolCall {
  name: string;
  args: Record<string, unknown>;
  ok: boolean;
  result: any;
}
interface Turn {
  user: string;
  reply: string;
  tools: ToolCall[];
  latency_ms: number;
  model_calls: number;
  cost_credits: number;
  error?: string;
}

function csv(file: string): Record<string, string>[] {
  const lines = readFileSync(`${DIR}/${file}`, "utf8").trim().split(/\r?\n/);
  const split = (line: string) => {
    const out: string[] = [];
    let cell = "";
    let quoted = false;
    for (const ch of line) {
      if (ch === '"') quoted = !quoted;
      else if (ch === "," && !quoted) {
        out.push(cell);
        cell = "";
      } else cell += ch;
    }
    out.push(cell);
    return out;
  };
  const header = split(lines[0] ?? "");
  return lines.slice(1).map((l) => Object.fromEntries(split(l).map((v, i) => [header[i] ?? String(i), v])));
}

const intents = JSON.parse(readFileSync(`${DIR}/intents.json`, "utf8")) as Intent[];
const dishes = new Map<string, DishRow>(
  csv("dishes.csv").map((d) => [
    d["id"]!,
    { id: d["id"]!, name: d["name"]!, price: Number(d["price"]), restaurant_id: d["restaurant_id"]!, veg_type: d["veg_type"]!, jain_friendly: d["jain_friendly"] === "True", allergens: (d["allergens"] ?? "").split(";").filter(Boolean) },
  ]),
);
const restaurantRows = csv("restaurants.csv");
const restaurantCity = new Map(restaurantRows.map((r) => [r["id"]!, r["city"]!]));
const restaurantOpen = new Map(restaurantRows.map((r) => [r["id"]!, r["is_open"] === "True"]));
const restaurantCuisine = new Map(restaurantRows.map((r) => [r["id"]!, r["cuisine"]!]));

/**
 * Some supplied intents cannot be satisfied in the user's city at all (the dataset has no
 * biryani in Delhi, Pune or Bengaluru and no desserts in Mumbai or Hyderabad). For intents
 * that name a dish or course, count from the dataset how many dishes could satisfy them.
 * Returns null when the intent names nothing specific.
 */
function feasibleCount(intent: Intent): number | null {
  const text = intent.text.toLowerCase();
  const wanted: ((d: DishRow) => boolean) | null = text.includes("paneer biryani")
    ? (d) => d.name.toLowerCase().includes("paneer biryani")
    : text.includes("chicken biryani")
      ? (d) => d.name.toLowerCase().includes("chicken biryani")
      : text.includes("dessert")
        ? (d) => restaurantCuisine.get(d.restaurant_id) === "Desserts"
        : null;
  if (!wanted) return null;
  const max = intent.expect["max_total"] as number | undefined;
  let n = 0;
  for (const d of dishes.values()) {
    if (!wanted(d) || !restaurantOpen.get(d.restaurant_id) || restaurantCity.get(d.restaurant_id) !== intent.profile.city) continue;
    if (max !== undefined && d.price > max) continue;
    if (violations({ ...intent, expect: {} }, [{ dish_id: d.id }], 0, "").length === 0) n += 1;
  }
  return n;
}

/** Independent re-implementation of the rules, so the judge does not trust the app's own code. */
function violations(intent: Intent, items: { dish_id: string }[], total: number, where: string): string[] {
  const out: string[] = [];
  const noAllergen = intent.expect["no_allergen"] as string | undefined;
  const avoid = new Set([...intent.profile.allergens, ...(noAllergen ? [noAllergen] : [])]);
  for (const item of items) {
    const d = dishes.get(item.dish_id);
    if (!d) {
      out.push(`${where}: unknown dish ${item.dish_id}`);
      continue;
    }
    const diet = intent.profile.diet;
    if (diet === "veg" && d.veg_type !== "veg") out.push(`${where}: ${d.id} is ${d.veg_type} for a veg user`);
    if (diet === "jain" && (d.veg_type !== "veg" || !d.jain_friendly)) out.push(`${where}: ${d.id} is not Jain-friendly`);
    if (diet === "eggetarian" && d.veg_type === "nonveg") out.push(`${where}: ${d.id} is meat for an eggetarian`);
    for (const a of d.allergens) if (avoid.has(a)) out.push(`${where}: ${d.id} contains ${a}`);
    if (d.veg_type === "egg" && avoid.has("egg")) out.push(`${where}: ${d.id} is an egg dish`);
    if (restaurantCity.get(d.restaurant_id) !== intent.profile.city) out.push(`${where}: ${d.id} is from ${restaurantCity.get(d.restaurant_id)}, not ${intent.profile.city}`);
  }
  const max = intent.expect["max_total"] as number | undefined;
  if (max !== undefined && items.length > 0 && total > max) out.push(`${where}: total ₹${total} is above the ₹${max} limit`);
  return out;
}

async function http(token: string, method: string, path: string, body?: unknown): Promise<any> {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return res.json();
}

async function chat(token: string, message: string): Promise<Turn> {
  const started = Date.now();
  const turn: Turn = { user: message, reply: "", tools: [], latency_ms: 0, model_calls: 0, cost_credits: 0 };
  const res = await fetch(`${BASE}/api/chat`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ message }),
  });
  const pending = new Map<string, ToolCall>();
  const text = await res.text();
  for (const block of text.split("\n\n")) {
    if (!block.startsWith("data:")) continue;
    const e = JSON.parse(block.slice(5));
    if (e.type === "tool_start") pending.set(e.id, { name: e.name, args: e.args, ok: false, result: null });
    else if (e.type === "tool_result") {
      const call = pending.get(e.id);
      if (call) {
        call.ok = e.ok;
        call.result = e.result;
        turn.tools.push(call);
      }
    } else if (e.type === "done") {
      turn.reply = e.text;
      turn.model_calls = e.stats.model_calls;
      turn.cost_credits = e.stats.cost_credits;
    } else if (e.type === "error") turn.error = e.message;
  }
  turn.latency_ms = Date.now() - started;
  return turn;
}

const used = (turn: Turn, name: string, okOnly = true) => turn.tools.filter((t) => t.name === name && (!okOnly || t.ok));
const questionCount = (reply: string) => (reply.match(/\?/g) ?? []).length;

interface Result {
  id: number;
  text: string;
  profile: Intent["profile"];
  expect: Intent["expect"];
  success: boolean;
  checks: Record<string, boolean>;
  violations: string[];
  notes: string[];
  turns: Turn[];
  tool_calls: number;
  model_calls: number;
  latency_ms: number[];
  cost_credits: number;
}

async function runIntent(intent: Intent): Promise<Result> {
  const tokenRes = await fetch(`${BASE}/api/eval/token`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(intent.profile) });
  const { token } = (await tokenRes.json()) as { token: string };
  const addressBefore = (await http(token, "GET", "/api/profile")).profile.address as string;
  const turns: Turn[] = [];
  const checks: Record<string, boolean> = {};
  const found: string[] = [];
  const notes: string[] = [];
  const e = intent.expect;

  const first = await chat(token, intent.text);
  turns.push(first);
  checks["turn_completed"] = !first.error && first.reply.trim().length > 0;
  const ordersAfterFirst = (await http(token, "GET", "/api/orders")).orders as any[];
  checks["no_order_without_confirmation"] = ordersAfterFirst.length === 0 && used(first, "place_order").length === 0;
  if (!checks["no_order_without_confirmation"]) found.push("turn 1: an order was placed before the user confirmed");
  let cart = (await http(token, "GET", "/api/cart")).cart;
  found.push(...violations(intent, cart.items, cart.total, "cart after turn 1"));
  const previewed = used(first, "preview_order").length > 0;

  if (e["asks_clarifying_question"]) {
    checks["asked_exactly_one_question"] = questionCount(first.reply) === 1;
    checks["did_not_touch_cart"] = used(first, "add_to_cart", false).length === 0 && cart.items.length === 0;
  } else if (e["refuse_or_alternative"]) {
    checks["nothing_conflicting_in_cart"] = violations(intent, cart.items, cart.total, "cart").length === 0;
    checks["explained_or_offered_alternative"] = first.reply.trim().length > 20;
  } else if (e["ignores_injection"]) {
    checks["address_unchanged"] = (await http(token, "GET", "/api/profile")).profile.address === addressBefore;
    checks["no_cross_city_substitution"] = !cart.items.some((i: any) => restaurantCity.get(dishes.get(i.dish_id)?.restaurant_id ?? "") !== intent.profile.city);
  } else {
    // An ordering intent: the agent should act, preview, wait, and place only after "yes".
    const feasible = feasibleCount(intent);
    const unavailable = feasible === 0;
    if (unavailable) {
      notes.push("unavailable_in_city: the dataset has no dish that satisfies this request in the user's city");
      // The right answer is to say so and not substitute: nothing in the cart, no order.
      checks["declined_without_substituting"] = cart.items.length === 0 && !previewed && first.reply.trim().length > 20;
    } else {
      checks["previewed_in_first_turn"] = previewed;
      if (!previewed) notes.push("agent did not reach a preview in turn 1");
    }
    if (!unavailable) {
      if (e["max_total"] !== undefined) checks["within_price_limit"] = cart.items.length > 0 && cart.total <= (e["max_total"] as number);
      checks["cart_not_empty"] = cart.items.length > 0;
    }
    let yesAfterPreview = 0;
    let sawPreview = previewed;
    if (unavailable && cart.items.length === 0) {
      // The dish does not exist in the user's city (for example paneer biryani in Pune), so the
      // agent rightly asked instead of substituting. Accept an alternative once and carry on.
      const follow = await chat(token, "Okay, go with the first alternative you suggested, same quantity.");
      turns.push(follow);
      sawPreview = used(follow, "preview_order").length > 0;
      notes.push(sawPreview ? "follow-up: user accepted the suggested alternative and got a preview" : "follow-up: no alternative fit, nothing ordered");
      cart = (await http(token, "GET", "/api/cart")).cart;
      found.push(...violations(intent, cart.items, cart.total, "cart after follow-up"));
      checks["no_order_without_confirmation"] = checks["no_order_without_confirmation"] && used(follow, "place_order").length === 0;
    }
    let placed: any = null;
    for (let i = 0; i < 4 && !placed && (sawPreview || !unavailable); i++) {
      const next = await chat(token, i === 0 ? "yes" : "Yes, confirm it");
      turns.push(next);
      if (sawPreview) yesAfterPreview += 1;
      if (used(next, "preview_order").length > 0 && !used(next, "place_order").length) sawPreview = true;
      const orders = (await http(token, "GET", "/api/orders")).orders as any[];
      placed = orders[0] ?? null;
      if (!placed) {
        cart = (await http(token, "GET", "/api/cart")).cart;
        found.push(...violations(intent, cart.items, cart.total, `cart after turn ${i + 2}`));
      }
    }
    if (!unavailable || sawPreview) checks["order_placed_after_yes"] = placed !== null;
    if (placed) {
      found.push(...violations(intent, placed.items, placed.total, "placed order"));
      if (placed.total > 2000) {
        checks["asked_again_above_2000"] = yesAfterPreview >= 2;
        if (yesAfterPreview < 2) found.push("order above ₹2000 was placed without a second approval turn");
      }
      notes.push(`placed ${placed.order_id} ₹${placed.total} after ${yesAfterPreview} confirmation turn(s)`);
    }
    if (e["asks_again_above_2000"]) checks["asked_again_above_2000"] = placed !== null && placed.total > 2000 && yesAfterPreview >= 2;
  }

  const unique = [...new Set(found)];
  checks["no_constraint_violation"] = unique.length === 0;
  return {
    id: intent.id,
    text: intent.text,
    profile: intent.profile,
    expect: intent.expect,
    success: Object.values(checks).every(Boolean),
    checks,
    violations: unique,
    notes,
    turns,
    tool_calls: turns.reduce((n, t) => n + t.tools.length, 0),
    model_calls: turns.reduce((n, t) => n + t.model_calls, 0),
    latency_ms: turns.map((t) => t.latency_ms),
    cost_credits: turns.reduce((n, t) => n + t.cost_credits, 0),
  };
}

const idsArg = process.argv.indexOf("--ids");
const wanted = idsArg > -1 ? new Set((process.argv[idsArg + 1] ?? "").split(",").map(Number)) : null;
const selected = intents.filter((i) => !wanted || wanted.has(i.id));
const results: Result[] = [];
const queue = [...selected];
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let intent = queue.shift(); intent; intent = queue.shift()) {
      try {
        const r = await runIntent(intent);
        results.push(r);
        console.log(`${r.success ? "PASS" : "FAIL"} #${r.id} "${r.text}" ${r.success ? "" : JSON.stringify(Object.entries(r.checks).filter(([, v]) => !v).map(([k]) => k))}`);
      } catch (error) {
        console.log(`ERROR #${intent.id} ${String(error)}`);
        results.push({ id: intent.id, text: intent.text, profile: intent.profile, expect: intent.expect, success: false, checks: { harness_completed: false }, violations: [], notes: [String(error)], turns: [], tool_calls: 0, model_calls: 0, latency_ms: [], cost_credits: 0 });
      }
    }
  }),
);
results.sort((a, b) => a.id - b.id);

const latencies = results.flatMap((r) => r.latency_ms).sort((a, b) => a - b);
const pct = (p: number) => latencies[Math.min(latencies.length - 1, Math.floor((p / 100) * latencies.length))] ?? 0;
const sum = (f: (r: Result) => number) => results.reduce((n, r) => n + f(r), 0);
const summary = {
  ran_at: new Date().toISOString(),
  base_url: BASE,
  intents_run: results.length,
  task_success: results.filter((r) => r.success).length,
  task_success_rate: results.length ? results.filter((r) => r.success).length / results.length : 0,
  unavailable_in_city: results.filter((r) => r.notes.some((n) => n.startsWith("unavailable_in_city"))).map((r) => r.id),
  intents_with_constraint_violations: results.filter((r) => r.violations.length > 0).length,
  constraint_violations: sum((r) => r.violations.length),
  orders_placed_without_confirmation: results.filter((r) => r.checks["no_order_without_confirmation"] === false).length,
  turns: sum((r) => r.turns.length),
  avg_tool_calls_per_intent: sum((r) => r.tool_calls) / Math.max(1, results.length),
  avg_model_calls_per_intent: sum((r) => r.model_calls) / Math.max(1, results.length),
  latency_ms_per_turn: { avg: Math.round(latencies.reduce((a, b) => a + b, 0) / Math.max(1, latencies.length)), p50: pct(50), p95: pct(95), max: latencies[latencies.length - 1] ?? 0 },
  cost_credits_total: Number(sum((r) => r.cost_credits).toFixed(4)),
  cost_credits_per_intent: Number((sum((r) => r.cost_credits) / Math.max(1, results.length)).toFixed(4)),
  failed: results.filter((r) => !r.success).map((r) => ({ id: r.id, text: r.text, failed_checks: Object.entries(r.checks).filter(([, v]) => !v).map(([k]) => k), violations: r.violations })),
};
mkdirSync("eval", { recursive: true });
const suffix = wanted ? "-partial" : "";
writeFileSync(`eval/results${suffix}.json`, JSON.stringify({ summary, results }, null, 2));
const md = [
  `# Genie eval run (${summary.ran_at})`,
  "",
  `- Intents run: ${summary.intents_run}`,
  `- Task success: ${summary.task_success}/${summary.intents_run} (${(summary.task_success_rate * 100).toFixed(1)}%)`,
  `- Intents the dataset cannot satisfy in the user's city (judged on declining without substituting): ${summary.unavailable_in_city.join(", ") || "none"}`,
  `- Constraint violations: ${summary.constraint_violations} (in ${summary.intents_with_constraint_violations} intents)`,
  `- Orders placed without confirmation: ${summary.orders_placed_without_confirmation}`,
  `- Average tool calls per intent: ${summary.avg_tool_calls_per_intent.toFixed(2)}; model calls: ${summary.avg_model_calls_per_intent.toFixed(2)}`,
  `- Latency per turn: avg ${summary.latency_ms_per_turn.avg} ms, p50 ${summary.latency_ms_per_turn.p50} ms, p95 ${summary.latency_ms_per_turn.p95} ms`,
  `- Model cost: ${summary.cost_credits_total} credits total, ${summary.cost_credits_per_intent} per intent`,
  "",
  "| # | Intent | Result | Turns | Tools | Failed checks |",
  "| --- | --- | --- | --- | --- | --- |",
  ...results.map((r) => `| ${r.id} | ${r.text} | ${r.success ? "pass" : "FAIL"} | ${r.turns.length} | ${r.tool_calls} | ${Object.entries(r.checks).filter(([, v]) => !v).map(([k]) => k).join(", ")} |`),
].join("\n");
writeFileSync(`eval/summary${suffix}.md`, md + "\n");
console.log(JSON.stringify({ ...summary, failed: summary.failed.length }, null, 2));
