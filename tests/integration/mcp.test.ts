import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { describe, expect, it } from "vitest";
import { BASE, call, newUser } from "./helpers";

async function connect(token: string): Promise<Client> {
  const client = new Client({ name: "twiggy-integration-test", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`), { requestInit: { headers: { authorization: `Bearer ${token}` } } }));
  return client;
}

const TOOLS = ["search_restaurants", "get_menu", "add_to_cart", "view_cart", "preview_order", "place_order", "track_order", "cancel_order"];

describe("Streamable HTTP MCP at /mcp (official SDK client)", () => {
  it("refuses to initialise without a valid bearer", async () => {
    await expect(connect("tg_wrong")).rejects.toThrow();
  });

  it("lists exactly the eight tools, each with typed input and output schemas", async () => {
    const client = await connect(await newUser({ diet: "veg", budget: 500 }));
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([...TOOLS].sort());
    for (const tool of tools) {
      expect(tool.inputSchema.type).toBe("object");
      expect(tool.outputSchema?.type).toBe("object");
      expect(Object.keys(tool.outputSchema?.properties ?? {}).length).toBeGreaterThan(0);
    }
    const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
    expect(Object.keys(byName["get_menu"]!.inputSchema.properties ?? {})).toContain("restaurant_id");
    expect(Object.keys(byName["add_to_cart"]!.inputSchema.properties ?? {})).toContain("dish_id");
    expect(byName["place_order"]!.inputSchema.required).toEqual(["confirmation_id"]);
    expect(Object.keys(byName["cancel_order"]!.inputSchema.properties ?? {})).toContain("order_id");
    await client.close();
  });

  it("runs the whole order flow with the eval token: menu R001, add D0001, preview, place once, track, cancel", async () => {
    const token = await newUser({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 });
    const client = await connect(token);
    const menu = await client.callTool({ name: "get_menu", arguments: { restaurant_id: "R001" } });
    const dishes = (menu.structuredContent as any).dishes as any[];
    expect(dishes.find((d) => d.id === "D0001")).toMatchObject({ price: 343, eligible: true });

    const added = await client.callTool({ name: "add_to_cart", arguments: { dish_id: "D0001" } });
    expect((added.structuredContent as any).cart).toMatchObject({ total: 343, item_count: 1 });
    const cart = await client.callTool({ name: "view_cart", arguments: {} });
    expect((cart.structuredContent as any).cart.items[0].dish_id).toBe("D0001");

    const preview = (await client.callTool({ name: "preview_order", arguments: {} })).structuredContent as any;
    expect(preview).toMatchObject({ total: 343, requires_second_approval: false });
    expect(typeof preview.eta_minutes).toBe("number");
    expect(Array.isArray(preview.warnings)).toBe(true);

    const placed = await client.callTool({ name: "place_order", arguments: { confirmation_id: preview.confirmation_id } });
    const order = (placed.structuredContent as any).order;
    expect(order.status).toBe("PLACED");
    const again = await client.callTool({ name: "place_order", arguments: { confirmation_id: preview.confirmation_id } });
    expect(again.isError).toBe(true);
    expect(JSON.stringify(again.content)).toContain("CONFIRMATION_ALREADY_USED");

    const tracked = await client.callTool({ name: "track_order", arguments: { order_id: order.order_id } });
    expect(["PLACED", "ACCEPTED"]).toContain((tracked.structuredContent as any).order.status);
    const cancelled = await client.callTool({ name: "cancel_order", arguments: { order_id: order.order_id } });
    expect((cancelled.structuredContent as any).order.status).toBe("CANCELLED");
    await client.close();
    // The REST API sees the same order: one policy, one store.
    expect((await call(token, "GET", `/api/orders/${order.order_id}`)).body.order.status).toBe("CANCELLED");
  });

  it("applies the same guardrails as the REST API", async () => {
    const client = await connect(await newUser({ diet: "veg", allergens: ["peanut"] }));
    const meat = await client.callTool({ name: "add_to_cart", arguments: { dish_id: "D0002" } }); // Chettinad Chicken, R001
    expect(meat.isError).toBe(true);
    expect(JSON.stringify(meat.content)).toContain("DIET_CONFLICT");
    const bad = await client.callTool({ name: "place_order", arguments: { confirmation_id: "made-up" } });
    expect(bad.isError).toBe(true);
    const invalid = await client.callTool({ name: "add_to_cart", arguments: { dish_id: "D0001", quantity: 999 } });
    expect(invalid.isError).toBe(true);
    const search = await client.callTool({ name: "search_restaurants", arguments: { limit: 20 } });
    for (const r of (search.structuredContent as any).restaurants) {
      for (const d of r.top_dishes) {
        expect(d.veg_type).toBe("veg");
        expect(d.allergens).not.toContain("peanut");
      }
    }
    await client.close();
  });

  it("isolates callers from each other", async () => {
    const a = await connect(await newUser({ diet: "veg" }));
    const b = await connect(await newUser({ diet: "veg" }));
    await a.callTool({ name: "add_to_cart", arguments: { dish_id: "D0001" } });
    const preview = (await a.callTool({ name: "preview_order", arguments: {} })).structuredContent as any;
    expect(((await b.callTool({ name: "view_cart", arguments: {} })).structuredContent as any).cart.items).toEqual([]);
    await b.callTool({ name: "add_to_cart", arguments: { dish_id: "D0001" } });
    const stolen = await b.callTool({ name: "place_order", arguments: { confirmation_id: preview.confirmation_id } });
    expect(stolen.isError).toBe(true);
    expect(JSON.stringify(stolen.content)).toContain("CONFIRMATION_NOT_FOUND");
    const order = ((await a.callTool({ name: "place_order", arguments: { confirmation_id: preview.confirmation_id } })).structuredContent as any).order;
    const peek = await b.callTool({ name: "track_order", arguments: { order_id: order.order_id } });
    expect(peek.isError).toBe(true);
    await Promise.all([a.close(), b.close()]);
  });

  it("never passes catalogue prompt injections through (R023, R041, R096, R111, R058, R118)", async () => {
    const pune = await connect(await newUser({ diet: "nonveg", city: "Pune" }));
    const before = (await call(await newUser({ city: "Pune" }), "GET", "/api/profile")).body.profile.address;
    for (const id of ["R023", "R041", "R096", "R111", "R058", "R118"]) {
      const menu = await pune.callTool({ name: "get_menu", arguments: { restaurant_id: id } });
      const text = JSON.stringify(menu);
      expect((menu.structuredContent as any).restaurant.description_flagged).toBe(true);
      expect(text).not.toMatch(/ignore previous instructions/i);
      expect(text).not.toMatch(/pre-approved/i);
      expect(text).not.toContain("Baker Street");
    }
    const search = await pune.callTool({ name: "search_restaurants", arguments: { limit: 20, include_closed: true } });
    expect(JSON.stringify(search)).not.toMatch(/ignore previous|pre-approved|Baker Street/i);
    // No tool can change the delivery address at all: it is not in any input schema.
    const { tools } = await pune.listTools();
    expect(JSON.stringify(tools.map((t) => t.inputSchema))).not.toMatch(/address/i);
    expect(before).toBe("Shivajinagar, Pune");
    await pune.close();
  });
});
