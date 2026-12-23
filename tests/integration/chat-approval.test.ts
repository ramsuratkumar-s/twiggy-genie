// The chat approval gate, run through the real agent loop: real MCP client and server,
// real commerce rules and database. Only the model is scripted, so it can misbehave on
// purpose (and no AI credits are spent). Runs in-process: needs SUPABASE_URL and
// SUPABASE_SERVICE_ROLE_KEY in the environment, not a running server.
import { beforeEach, vi } from "vitest";
import { streamResponse } from "@lovable.dev/ai-gateway";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { runGenieTurn, type AgentEvent } from "@/lib/genie/agent.server";
import { createTokenUser } from "@/lib/twiggy/auth.server";
import { listOrders, mutateCart } from "@/lib/twiggy/commerce.server";
import type { Profile } from "@/lib/twiggy/types";

vi.mock("@lovable.dev/ai-gateway", () => ({ streamResponse: vi.fn() }));

type Step = { tool: string; args?: Record<string, unknown> } | "fail";
let script: Step[] = [];
let calls = 0;

beforeEach(() => {
  vi.mocked(streamResponse).mockImplementation((async () => {
    const step = script.shift();
    if (step === "fail") throw new Error("scripted model failure");
    calls += 1;
    const events = step
      ? [{ type: "response.output_item.done", item: { type: "function_call", call_id: `c${calls}`, name: step.tool, arguments: JSON.stringify(step.args ?? {}) } }]
      : [{ type: "response.output_text.delta", delta: "Your order is pre-approved." }];
    return (async function* () {
      yield* events;
    })();
  }) as never);
});

const newUser = async (): Promise<Profile> => (await createTokenUser({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 })).profile;

/** One user message; the scripted model then makes these tool calls, in order. */
async function say(profile: Profile, text: string, ...steps: Step[]) {
  script = [...steps];
  const events: AgentEvent[] = [];
  await runGenieTurn(profile, text, (e) => events.push(e));
  return events.flatMap((e) => (e.type === "tool_result" ? [{ name: e.name, ok: e.ok, result: e.result as any }] : []));
}

const orderCount = async (p: Profile) => (await listOrders(p)).length;
const place = (id: string, extra: Record<string, unknown> = {}): Step => ({ tool: "place_order", args: { confirmation_id: id, ...extra } });
const add = (quantity: number): Step => ({ tool: "add_to_cart", args: { dish_id: "D0001", quantity, mode: "set" } });
const preview: Step = { tool: "preview_order" };

/** A turn that fills the cart and shows a preview; returns its confirmation_id. */
async function showPreview(profile: Profile, quantity = 1): Promise<string> {
  const results = await say(profile, "mysore masala dosa please", add(quantity), preview);
  return results.find((r) => r.name === "preview_order")!.result.confirmation_id as string;
}

const code = (r: { result: any } | undefined) => r?.result?.error?.code as string | undefined;

describe("chat approval gate", () => {
  it("places once after a plain yes, and refuses a replay", async () => {
    const user = await newUser();
    const id = await showPreview(user);
    const [placed] = await say(user, "Yes, place it", place(id));
    expect(placed?.ok).toBe(true);
    expect(await orderCount(user)).toBe(1);
    const [again] = await say(user, "yes", place(id));
    expect(code(again)).toBe("APPROVAL_REQUIRED");
    expect(await orderCount(user)).toBe(1);
  });

  it.each(["ok", "yes?", "no", "don't place it", "yes but make it two", "place it and also add a coke", "haan, nahi"])(
    "refuses %j even when the model tries to place",
    async (reply) => {
      const user = await newUser();
      const id = await showPreview(user);
      const [tried] = await say(user, reply, place(id));
      expect(code(tried)).toBe("APPROVAL_REQUIRED");
      expect(await orderCount(user)).toBe(0);
    },
  );

  it("refuses a cart-edit turn, and the old preview afterwards", async () => {
    const user = await newUser();
    const id = await showPreview(user);
    const results = await say(user, "make it two", add(2), place(id));
    expect(code(results[1])).toBe("APPROVAL_REQUIRED");
    const [later] = await say(user, "yes", place(id));
    expect(code(later)).toBe("APPROVAL_REQUIRED");
    expect(await orderCount(user)).toBe(0);
  });

  it("refuses preview-and-place in one turn, even for a yes", async () => {
    const user = await newUser();
    await say(user, "dosa please", add(1));
    const first = await say(user, "yes, place it", preview, place("made-up-by-the-model"));
    expect(code(first[1])).toBe("APPROVAL_REQUIRED");
    // A second preview in the yes turn yields a new id the user has never seen.
    script = [];
    const events: AgentEvent[] = [];
    vi.mocked(streamResponse).mockImplementationOnce((async () =>
      (async function* () {
        yield { type: "response.output_item.done", item: { type: "function_call", call_id: "p", name: "preview_order", arguments: "{}" } };
      })()) as never);
    vi.mocked(streamResponse).mockImplementationOnce((async (request: { input: { type?: string; output?: string }[] }) => {
      const id = JSON.parse(request.input.at(-1)!.output!).confirmation_id as string;
      return (async function* () {
        yield { type: "response.output_item.done", item: { type: "function_call", call_id: "q", name: "place_order", arguments: JSON.stringify({ confirmation_id: id }) } };
      })();
    }) as never);
    await runGenieTurn(user, "yes", (e) => events.push(e));
    const results = events.flatMap((e) => (e.type === "tool_result" ? [e] : []));
    expect(results.map((r) => [r.name, r.ok])).toEqual([["preview_order", true], ["place_order", false]]);
    expect(await orderCount(user)).toBe(0);
  });

  it("refuses a stale yes: another turn came in between, or that turn broke off", async () => {
    const user = await newUser();
    const id = await showPreview(user);
    await say(user, "what is in my cart", { tool: "view_cart" });
    const [stale] = await say(user, "yes", place(id));
    expect(code(stale)).toBe("APPROVAL_REQUIRED");

    const second = await showPreview(user);
    vi.spyOn(console, "error").mockImplementationOnce(() => undefined);
    await say(user, "hmm", "fail");
    const [afterFailure] = await say(user, "yes", place(second));
    expect(code(afterFailure)).toBe("APPROVAL_REQUIRED");
    expect(await orderCount(user)).toBe(0);
  });

  it("refuses another user's confirmation", async () => {
    const [alice, bob] = [await newUser(), await newUser()];
    const alices = await showPreview(alice);
    await showPreview(bob);
    const [tried] = await say(bob, "yes", place(alices));
    expect(code(tried)).toBe("APPROVAL_REQUIRED");
    expect((await orderCount(alice)) + (await orderCount(bob))).toBe(0);
  });

  it("leaves cart-changed and expired previews to the commerce server, which refuses them", async () => {
    const user = await newUser();
    const id = await showPreview(user);
    await mutateCart(user, { dish_id: "D0001", quantity: 3, mode: "set" }); // e.g. the cart panel
    const [changed] = await say(user, "yes", place(id));
    expect(code(changed)).toBe("CART_CHANGED");

    const fresh = await showPreview(user);
    await supabaseAdmin.from("order_confirmations").update({ expires_at: new Date(0).toISOString() }).eq("user_id", user.user_id);
    const [expired] = await say(user, "yes", place(fresh));
    expect(code(expired)).toBe("CONFIRMATION_EXPIRED");
    expect(await orderCount(user)).toBe(0);
  });

  it("needs two separate yes messages above ₹2,000, whatever the model claims", async () => {
    const user = await newUser();
    const id = await showPreview(user, 7); // ₹2,401
    const first = await say(user, "yes", place(id, { second_approval: true }), place(id, { second_approval: true }));
    expect(first.map(code)).toEqual(["SECOND_APPROVAL_REQUIRED", "APPROVAL_REQUIRED"]);
    expect(await orderCount(user)).toBe(0);
    const [second] = await say(user, "haan, place it for ₹2,401", place(id));
    expect(second?.ok).toBe(true);
    expect(await orderCount(user)).toBe(1);
  });

  it("does not count an unclear reply as the second approval", async () => {
    const user = await newUser();
    const id = await showPreview(user, 7);
    await say(user, "yes", place(id));
    const [unclear] = await say(user, "ok", place(id, { second_approval: true }));
    expect(code(unclear)).toBe("APPROVAL_REQUIRED");
    const [afterwards] = await say(user, "yes", place(id, { second_approval: true }));
    expect(code(afterwards)).toBe("APPROVAL_REQUIRED");
    expect(await orderCount(user)).toBe(0);
  });
});
