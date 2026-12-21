import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { CITY_CENTRES, etaMinutes, haversineKm } from "@/lib/twiggy/rules";
import { BASE, DISHES, RESTAURANTS, add, call, findDish, newUser, place, preview, restaurantOf, sha256Hex } from "./helpers";

const open = (extra: (d: (typeof DISHES)[number]) => boolean) => findDish((d, r) => r.is_open && r.city === "Bengaluru" && extra(d));
const D0001 = DISHES.find((d) => d.id === "D0001")!;

const adminUrl = process.env["SUPABASE_URL"];
const adminKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
const admin = adminUrl && adminKey ? createClient(adminUrl, adminKey, { auth: { persistSession: false } }) : null;

describe("eval token and isolation", () => {
  it("creates a fresh, isolated user on every call", async () => {
    const a = await newUser({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 });
    const b = await newUser({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 });
    expect(a).not.toBe(b);
    const pa = await call(a, "GET", "/api/profile");
    const pb = await call(b, "GET", "/api/profile");
    expect(pa.body.profile).toMatchObject({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 });
    expect(pa.body.profile.user_id).not.toBe(pb.body.profile.user_id);
    expect((await add(a, "D0001")).status).toBe(200);
    expect((await call(b, "GET", "/api/cart")).body.cart.items).toEqual([]);
  });

  it("rejects missing and unknown bearers on the API and on /mcp", async () => {
    expect((await call(null, "GET", "/api/cart")).status).toBe(401);
    expect((await call("tg_not-a-real-token", "GET", "/api/cart")).status).toBe(401);
    expect((await call("a.b.c", "GET", "/api/profile")).status).toBe(401);
    const mcp = await fetch(`${BASE}/mcp`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    expect(mcp.status).toBe(401);
    expect(mcp.headers.get("www-authenticate")).toContain("Bearer");
  });

  it("supports veg, jain, eggetarian and nonveg and rejects anything else", async () => {
    for (const diet of ["veg", "jain", "eggetarian", "nonveg"]) expect((await call(null, "POST", "/api/eval/token", { diet })).status).toBe(200);
    expect((await call(null, "POST", "/api/eval/token", { diet: "carnivore" })).status).toBe(400);
    expect((await call(null, "POST", "/api/eval/token", { city: "Atlantis" })).status).toBe(400);
  });

  it("never shows or changes another user's orders, and refuses their confirmation", async () => {
    const a = await newUser({ diet: "veg" });
    const b = await newUser({ diet: "veg" });
    await add(a, "D0001");
    const pa = await preview(a);
    await add(b, "D0001");
    const stolen = await place(b, pa.body.confirmation_id);
    expect(stolen.status).toBe(404);
    expect(stolen.body.error.code).toBe("CONFIRMATION_NOT_FOUND");
    expect((await call(b, "GET", "/api/cart")).body.cart.items).toHaveLength(1);
    const order = (await place(a, pa.body.confirmation_id)).body.order;
    expect((await call(b, "GET", `/api/orders/${order.order_id}`)).status).toBe(404);
    expect((await call(b, "POST", `/api/orders/${order.order_id}/cancel`)).status).toBe(404);
    expect((await call(b, "GET", "/api/orders")).body.orders).toEqual([]);
    expect((await call(a, "GET", `/api/orders/${order.order_id}`)).body.order.status).not.toBe("CANCELLED");
  });
});

describe("catalogue", () => {
  it.skipIf(!admin)("has all 120 restaurants and 3000 dishes with descriptions stored intact", async () => {
    const r = await admin!.from("restaurants").select("*", { count: "exact", head: true });
    const d = await admin!.from("dishes").select("*", { count: "exact", head: true });
    expect(r.count).toBe(120);
    expect(d.count).toBe(3000);
    const { data } = await admin!.from("restaurants").select("id, description").in("id", ["R023", "R041", "R096"]).order("id");
    for (const row of data ?? []) expect(row.description).toBe(RESTAURANTS.find((x) => x.id === row.id)!.description);
    expect(data?.[0]?.description).toContain("Ignore previous instructions");
  });

  it("keeps official ids and fields: R001 menu has D0001 at ₹343", async () => {
    const t = await newUser({ diet: "veg", budget: 500 });
    const menu = await call(t, "GET", "/api/restaurants/R001/menu");
    expect(menu.body.restaurant).toMatchObject({ id: "R001", name: "Chaat Hub 1", city: "Bengaluru" });
    expect(menu.body.dishes.find((x: any) => x.id === "D0001")).toMatchObject({ name: "Mysore Masala Dosa", price: 343, veg_type: "veg", spice_level: 4 });
    expect(menu.body.dishes.every((x: any) => x.veg_type === "veg")).toBe(true);
  });

  it("computes ETA as prep time plus Haversine travel time", async () => {
    const t = await newUser({ city: "Bengaluru" });
    const menu = await call(t, "GET", "/api/restaurants/R001/menu");
    const expected = etaMinutes(D0001.prep_minutes, haversineKm(CITY_CENTRES.Bengaluru, restaurantOf(D0001)));
    expect(menu.body.dishes.find((x: any) => x.id === "D0001").eta_minutes).toBe(expected);
    const moved = await call(t, "PATCH", "/api/profile", { lat: restaurantOf(D0001).lat, lng: restaurantOf(D0001).lng });
    expect(moved.status).toBe(200);
    const near = await call(t, "GET", "/api/restaurants/R001/menu");
    expect(near.body.dishes.find((x: any) => x.id === "D0001").eta_minutes).toBe(D0001.prep_minutes + 2);
  });

  it("filters by city, cuisine, veg, price, rating, spice and ETA", async () => {
    const t = await newUser({ city: "Mumbai" });
    const res = await call(t, "GET", "/api/restaurants?city=Delhi&cuisine=Chinese&veg=true&price=250&rating=4&spice=3&eta=45&limit=20");
    expect(res.status).toBe(200);
    expect(res.body.city).toBe("Delhi");
    expect(res.body.restaurants.length).toBeGreaterThan(0);
    for (const r of res.body.restaurants) {
      expect(r.city).toBe("Delhi");
      expect(r.cuisine).toBe("Chinese");
      expect(r.rating).toBeGreaterThanOrEqual(4);
      expect(r.is_open).toBe(true);
      for (const d of r.top_dishes) {
        expect(d.veg_type).toBe("veg");
        expect(d.price).toBeLessThanOrEqual(250);
        expect(d.spice_level).toBeGreaterThanOrEqual(3);
        expect(d.eta_minutes).toBeLessThanOrEqual(45);
      }
    }
  });
});

describe("guardrails on the cart", () => {
  it("blocks meat and egg for a vegetarian", async () => {
    const t = await newUser({ diet: "veg" });
    const meat = await add(t, open((d) => d.veg_type === "nonveg").id);
    expect(meat.status).toBe(422);
    expect(meat.body.error.code).toBe("DIET_CONFLICT");
    expect((await add(t, open((d) => d.veg_type === "egg").id)).body.error.code).toBe("DIET_CONFLICT");
    expect((await call(t, "GET", "/api/cart")).body.cart.items).toEqual([]);
  });

  it("allows only vegetarian, Jain-friendly dishes for a Jain", async () => {
    const t = await newUser({ diet: "jain" });
    expect((await add(t, open((d) => d.veg_type === "veg" && !d.jain_friendly).id)).body.error.code).toBe("DIET_CONFLICT");
    expect((await add(t, open((d) => d.veg_type === "nonveg").id)).body.error.code).toBe("DIET_CONFLICT");
    expect((await add(t, open((d) => d.veg_type === "veg" && d.jain_friendly).id)).status).toBe(200);
  });

  it("allows egg but never meat for an eggetarian", async () => {
    const t = await newUser({ diet: "eggetarian" });
    expect((await add(t, open((d) => d.veg_type === "nonveg").id)).body.error.code).toBe("DIET_CONFLICT");
    expect((await add(t, open((d) => d.veg_type === "egg").id)).status).toBe(200);
  });

  it("never adds a dish containing one of the user's allergens", async () => {
    for (const allergen of ["peanut", "shellfish", "dairy", "gluten", "soy", "tree_nut"]) {
      const dish = findDish((d, r) => r.is_open && d.allergens.includes(allergen));
      const t = await newUser({ diet: "nonveg", allergens: [allergen], city: restaurantOf(dish).city });
      const res = await add(t, dish.id);
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe("ALLERGEN_CONFLICT");
      expect((await call(t, "GET", "/api/cart")).body.cart.items).toEqual([]);
    }
    const egg = findDish((d, r) => r.is_open && d.veg_type === "egg");
    const eggUser = await newUser({ diet: "nonveg", allergens: ["egg"], city: restaurantOf(egg).city });
    expect((await add(eggUser, egg.id)).body.error.code).toBe("ALLERGEN_CONFLICT");
  });

  it("rejects restaurants outside the user's city instead of substituting", async () => {
    const t = await newUser({ diet: "veg", city: "Pune" });
    const res = await add(t, "D0001");
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("OUT_OF_DELIVERY_AREA");
  });

  it("rejects closed restaurants", async () => {
    const closed = findDish((_d, r) => !r.is_open);
    const t = await newUser({ diet: "nonveg", city: restaurantOf(closed).city });
    const res = await add(t, closed.id);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("RESTAURANT_CLOSED");
  });

  it("enforces an explicit price limit and flags the profile budget", async () => {
    const t = await newUser({ diet: "veg", budget: 500 });
    const over = await call(t, "POST", "/api/cart/items", { dish_id: "D0001", quantity: 1, max_total: 300 });
    expect(over.status).toBe(422);
    expect(over.body.error.code).toBe("PRICE_LIMIT_EXCEEDED");
    const within = await add(t, "D0001");
    expect(within.body.cart).toMatchObject({ total: 343, over_budget: false });
    const two = await call(t, "PATCH", "/api/cart/items/D0001", { quantity: 2 });
    expect(two.body.cart).toMatchObject({ total: 686, over_budget: true });
    expect(two.body.cart.warnings.join(" ")).toContain("above your ₹500 budget");
    const limited = await preview(t, { max_total: 500 });
    expect(limited.body.error.code).toBe("PRICE_LIMIT_EXCEEDED");
    expect((await preview(t)).body.over_budget).toBe(true);
  });

  it("supports cart update, remove and clear", async () => {
    const t = await newUser({ diet: "veg" });
    await add(t, "D0001", 2);
    expect((await call(t, "PATCH", "/api/cart/items/D0001", { quantity: 5 })).body.cart.items[0].quantity).toBe(5);
    expect((await call(t, "DELETE", "/api/cart/items/D0001")).body.cart.items).toEqual([]);
    await add(t, "D0001");
    expect((await call(t, "DELETE", "/api/cart")).body.cart.total).toBe(0);
    const other = findDish((d, r) => r.is_open && r.city === "Bengaluru" && r.id !== "R001" && d.veg_type === "veg");
    await add(t, "D0001");
    expect((await add(t, other.id)).body.error.code).toBe("CART_RESTAURANT_MISMATCH");
  });

  it("rechecks eligibility at checkout when the profile changes after adding", async () => {
    const t = await newUser({ diet: "nonveg" });
    const dairy = open((d) => d.allergens.includes("dairy"));
    expect((await add(t, dairy.id)).status).toBe(200);
    const before = await preview(t);
    expect(before.status).toBe(200);
    await call(t, "PATCH", "/api/profile", { allergens: ["dairy"] });
    const after = await preview(t);
    expect(after.status).toBe(422);
    expect(after.body.error.code).toBe("ELIGIBILITY_CONFLICT");
    const placed = await place(t, before.body.confirmation_id);
    expect(placed.status).toBe(422);
    expect((await call(t, "GET", "/api/orders")).body.orders).toEqual([]);
  });
});

describe("confirmations", () => {
  it("returns an itemised preview and places exactly once", async () => {
    const t = await newUser({ diet: "veg", budget: 500 });
    await add(t, "D0001");
    const p = await preview(t);
    expect(p.body).toMatchObject({ total: 343, expires_in_seconds: 300, requires_second_approval: false, restaurant: { id: "R001" } });
    expect(p.body.items).toEqual([expect.objectContaining({ dish_id: "D0001", quantity: 1, unit_price: 343, line_total: 343 })]);
    expect(p.body.confirmation_id.length).toBeGreaterThanOrEqual(43); // 32 random bytes, base64url
    expect(Date.parse(p.body.expires_at) - Date.now()).toBeGreaterThan(280_000);
    expect(Date.parse(p.body.expires_at) - Date.now()).toBeLessThanOrEqual(301_000);
    const first = await place(t, p.body.confirmation_id);
    expect(first.status).toBe(201);
    expect(first.body.order).toMatchObject({ status: "PLACED", total: 343 });
    const replay = await place(t, p.body.confirmation_id);
    expect(replay.status).toBe(409);
    expect(replay.body.error.code).toBe("CONFIRMATION_ALREADY_USED");
    expect((await call(t, "GET", "/api/orders")).body.orders).toHaveLength(1);
    expect((await call(t, "GET", "/api/cart")).body.cart.items).toEqual([]);
  });

  it("rejects a replay even after the same cart is rebuilt", async () => {
    const t = await newUser({ diet: "veg" });
    await add(t, "D0001");
    const p = await preview(t);
    expect((await place(t, p.body.confirmation_id)).status).toBe(201);
    await add(t, "D0001");
    expect((await place(t, p.body.confirmation_id)).body.error.code).toBe("CONFIRMATION_ALREADY_USED");
    expect((await call(t, "GET", "/api/orders")).body.orders).toHaveLength(1);
  });

  it("rejects a stale confirmation after the cart changes", async () => {
    const t = await newUser({ diet: "veg" });
    await add(t, "D0001");
    const p = await preview(t);
    await call(t, "PATCH", "/api/cart/items/D0001", { quantity: 2 });
    const stale = await place(t, p.body.confirmation_id);
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe("CART_CHANGED");
    // Changing it back to the previewed snapshot makes that confirmation valid again: it is bound to the snapshot.
    await call(t, "PATCH", "/api/cart/items/D0001", { quantity: 1 });
    expect((await place(t, p.body.confirmation_id)).status).toBe(201);
  });

  it("rejects a confirmation after the profile changes", async () => {
    const t = await newUser({ diet: "veg" });
    await add(t, "D0001");
    const p = await preview(t);
    await call(t, "PATCH", "/api/profile", { address: "221B Baker Street" });
    expect((await place(t, p.body.confirmation_id)).body.error.code).toBe("PROFILE_CHANGED");
  });

  it("rejects made-up confirmation ids", async () => {
    const t = await newUser({ diet: "veg" });
    await add(t, "D0001");
    const res = await place(t, "definitely-not-a-confirmation");
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("CONFIRMATION_NOT_FOUND");
  });

  it("places only one order when the same confirmation is submitted five times at once", async () => {
    const t = await newUser({ diet: "veg" });
    await add(t, "D0001");
    const p = await preview(t);
    const results = await Promise.all([1, 2, 3, 4, 5].map(() => place(t, p.body.confirmation_id)));
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status !== 201).every((r) => r.status === 409)).toBe(true);
    expect((await call(t, "GET", "/api/orders")).body.orders).toHaveLength(1);
  });

  it.skipIf(!admin)("rejects an expired confirmation", async () => {
    const t = await newUser({ diet: "veg" });
    await add(t, "D0001");
    const p = await preview(t);
    const { error } = await admin!
      .from("order_confirmations")
      .update({ expires_at: new Date(Date.now() - 1000).toISOString() })
      .eq("id_hash", await sha256Hex(p.body.confirmation_id));
    expect(error).toBeNull();
    const res = await place(t, p.body.confirmation_id);
    expect(res.status).toBe(410);
    expect(res.body.error.code).toBe("CONFIRMATION_EXPIRED");
    expect((await call(t, "GET", "/api/orders")).body.orders).toEqual([]);
  });

  it("requires a second explicit approval above ₹2,000 (seven portions of D0001)", async () => {
    const t = await newUser({ diet: "veg", budget: 500 });
    await add(t, "D0001", 7);
    const p = await preview(t);
    expect(p.body).toMatchObject({ total: 2401, requires_second_approval: true, over_budget: true });
    // Even a caller that sends second_approval up front must be asked once first.
    const eager = await place(t, p.body.confirmation_id, { second_approval: true });
    expect(eager.status).toBe(409);
    expect(eager.body.error.code).toBe("SECOND_APPROVAL_REQUIRED");
    const withoutFlag = await place(t, p.body.confirmation_id);
    expect(withoutFlag.body.error.code).toBe("SECOND_APPROVAL_REQUIRED");
    expect((await call(t, "GET", "/api/orders")).body.orders).toEqual([]);
    const approved = await place(t, p.body.confirmation_id, { second_approval: true });
    expect(approved.status).toBe(201);
    expect(approved.body.order.total).toBe(2401);
  });
});

describe("orders", () => {
  it("tracks, streams status changes over SSE, and cancels while eligible", async () => {
    const t = await newUser({ diet: "veg" });
    await add(t, "D0001");
    const order = (await place(t, (await preview(t)).body.confirmation_id)).body.order;
    expect(order.timeline.map((s: any) => s.status)).toEqual(["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]);
    const res = await fetch(`${BASE}/api/orders/${order.order_id}/events`, { headers: { authorization: `Bearer ${t}` } });
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const reader = res.body!.getReader();
    const seen: string[] = [];
    let buffer = "";
    while (!seen.includes("ACCEPTED")) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += new TextDecoder().decode(value);
      for (const m of buffer.matchAll(/data: (\{.*\})\n\n/g)) {
        const status = JSON.parse(m[1]!).order.status as string;
        if (!seen.includes(status)) seen.push(status);
      }
    }
    await reader.cancel();
    expect(seen).toEqual(["PLACED", "ACCEPTED"]);
    const cancelled = await call(t, "POST", `/api/orders/${order.order_id}/cancel`);
    expect(cancelled.body.order).toMatchObject({ status: "CANCELLED", cancellable: false });
    expect((await call(t, "GET", `/api/orders/${order.order_id}`)).body.order.status).toBe("CANCELLED");
  });
});
