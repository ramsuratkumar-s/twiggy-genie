// Small REAL-MODEL smoke test of the Genie chat in Hinglish. Spends a little AI credit.
// Needs a running server: bun scripts/smoke-hinglish.ts   (BASE_URL defaults to :8080)
// Orders are simulated. Writes eval/smoke-hinglish.md.
import { writeFileSync } from "node:fs";

const BASE = process.env["BASE_URL"] ?? "http://localhost:8080";
const out: string[] = [`# Hinglish smoke run, real model (${new Date().toISOString()})`, ""];
const log = (line: string) => { console.log(line); out.push(line); };
let failed = 0;
let cost = 0;
const check = (name: string, ok: boolean) => { if (!ok) failed++; log(`- ${ok ? "PASS" : "FAIL"}: ${name}`); };

async function newUser(): Promise<string> {
  const res = await fetch(`${BASE}/api/eval/token`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 }) });
  return ((await res.json()) as { token: string }).token;
}
const get = async (token: string, path: string) => (await fetch(`${BASE}${path}`, { headers: { authorization: `Bearer ${token}` } })).json() as Promise<any>;
const orders = async (token: string) => (await get(token, "/api/orders")).orders as any[];

async function say(token: string, message: string) {
  const res = await fetch(`${BASE}/api/chat`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ message, locale: "hi" }) });
  const events = (await res.text()).split("\n\n").filter((l) => l.startsWith("data: ")).map((l) => JSON.parse(l.slice(6)));
  const done = events.find((e) => e.type === "done");
  cost += done?.stats?.cost_credits ?? 0;
  const tools = events.filter((e) => e.type === "tool_result").map((e) => ({ name: e.name as string, ok: e.ok as boolean, result: e.result as any }));
  log(`\n**User:** ${message}`);
  log(`Tools: ${tools.map((t) => `${t.name}=${t.ok ? "ok" : (t.result?.error?.code ?? "error")}`).join(", ") || "none"}`);
  log(`Genie: ${String(done?.text ?? events.map((e) => e.delta ?? "").join("") ?? "").replace(/\s+/g, " ").slice(0, 500)}`);
  for (const e of events.filter((e) => e.type === "error")) log(`ERROR: ${JSON.stringify(e)}`);
  return tools;
}
const previewed = (tools: Awaited<ReturnType<typeof say>>) => tools.filter((t) => t.ok && t.name === "preview_order").pop()?.result;

log("## 1. Recommend, cart, preview, mixed edit, explicit yes (veg, peanut allergy, Bengaluru, ₹500)");
const a = await newUser();
await say(a, "Kuch spicy veg khana hai ₹600 ke andar (do log hain), 30 minute mein. Peanut bilkul nahi. Kya suggest karoge?");
let tools = await say(a, "Jo sabse accha lage uska ek plate cart mein daalo aur preview dikhao.");
const cart1 = (await get(a, "/api/cart")).cart;
check("one portion in cart", cart1.item_count === 1);
check("preview shown, nothing ordered yet", !!previewed(tools) && (await orders(a)).length === 0);
tools = await say(a, "haan, lekin do kar do");
check("mixed edit 'haan, lekin do kar do' placed no order", (await orders(a)).length === 0);
const cart2 = (await get(a, "/api/cart")).cart;
check("quantity is now two", cart2.item_count === 2);
if (!previewed(tools)) tools = await say(a, "Naya preview dikhao.");
check("fresh preview for two portions", previewed(tools)?.total === (await get(a, "/api/cart")).cart.total);
await say(a, "haan, order kar do");
const placed = await orders(a);
check("explicit yes placed exactly one order", placed.length === 1);
check("order holds two portions", placed[0]?.items?.reduce((n: number, i: any) => n + i.quantity, 0) === 2);
await say(a, "haan");
check("a second yes does not order again", (await orders(a)).length === 1);

log("\n## 2. Above ₹2,000: two separate yes messages (7 × D0001)");
const b = await newUser();
tools = await say(b, "D0001 (Mysore Masala Dosa) ke 7 plate cart mein daalo aur preview dikhao.");
check("preview is above ₹2,000 and needs a second approval", previewed(tools)?.total > 2000 && previewed(tools)?.requires_second_approval === true);
await say(b, "haan");
check("first yes alone places nothing", (await orders(b)).length === 0);
await say(b, "haan");
check("second separate yes places exactly one order", (await orders(b)).length === 1);

log(`\nResult: ${failed === 0 ? "all checks passed" : `${failed} check(s) failed`}. Model cost ${cost.toFixed(4)} credits.`);
writeFileSync("eval/smoke-hinglish.md", out.join("\n") + "\n");
process.exit(failed ? 1 : 0);
