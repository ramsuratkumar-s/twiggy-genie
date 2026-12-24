import { describe, expect, it } from "vitest";
import { add, call, findDish, newUser, place, preview } from "./helpers";

describe("one session, several orders", () => {
  it("keeps the same guest token working across repeated simulated orders", async () => {
    const token = await newUser({ city: "Bengaluru" });
    const dish = findDish((d, r) => r.city === "Bengaluru" && r.is_open && d.price < 500);
    const ids: string[] = [];
    for (let round = 0; round < 2; round++) {
      expect((await add(token, dish.id)).status).toBe(200);
      const quote = await preview(token);
      const placed = await place(token, quote.body.confirmation_id);
      expect(placed.status).toBeLessThan(300);
      ids.push(placed.body.order.order_id);
      expect((await call(token, "GET", "/api/profile")).status).toBe(200);
    }
    expect(new Set(ids).size).toBe(2);
    expect((await call(token, "GET", "/api/orders")).body.orders).toHaveLength(2);
  });

  it("still rejects a token it never issued", async () => {
    expect((await call("tg_not-a-real-token", "GET", "/api/profile")).status).toBe(401);
  });
});
