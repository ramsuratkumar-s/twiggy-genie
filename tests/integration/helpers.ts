import { readFileSync } from "node:fs";
import path from "node:path";

export const BASE = process.env["TWIGGY_BASE_URL"] ?? "http://localhost:8080";

export interface Dish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
}
export interface Restaurant {
  id: string;
  name: string;
  city: string;
  description: string;
  lat: number;
  lng: number;
  is_open: boolean;
}

function parseCsv(file: string): Record<string, string>[] {
  const text = readFileSync(path.resolve(process.cwd(), "data/twiggy_genie_v1", file), "utf8").trim();
  const rows: string[][] = [];
  for (const line of text.split(/\r?\n/)) {
    const cells: string[] = [];
    let cell = "";
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (quoted) {
        if (ch === '"' && line[i + 1] === '"') {
          cell += '"';
          i++;
        } else if (ch === '"') quoted = false;
        else cell += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === ",") {
        cells.push(cell);
        cell = "";
      } else cell += ch;
    }
    cells.push(cell);
    rows.push(cells);
  }
  const header = rows[0] ?? [];
  return rows.slice(1).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ""])));
}

/** The official dataset, read straight from the CSVs: the tests' independent source of truth. */
export const RESTAURANTS: Restaurant[] = parseCsv("restaurants.csv").map((r) => ({
  id: r["id"] ?? "",
  name: r["name"] ?? "",
  city: r["city"] ?? "",
  description: r["description"] ?? "",
  lat: Number(r["lat"]),
  lng: Number(r["lng"]),
  is_open: r["is_open"] === "True",
}));
export const DISHES: Dish[] = parseCsv("dishes.csv").map((d) => ({
  id: d["id"] ?? "",
  restaurant_id: d["restaurant_id"] ?? "",
  name: d["name"] ?? "",
  veg_type: d["veg_type"] ?? "",
  jain_friendly: d["jain_friendly"] === "True",
  spice_level: Number(d["spice_level"]),
  allergens: (d["allergens"] ?? "").split(";").filter(Boolean),
  price: Number(d["price"]),
  prep_minutes: Number(d["prep_minutes"]),
}));

export const restaurantOf = (dish: Dish) => RESTAURANTS.find((r) => r.id === dish.restaurant_id)!;
export function findDish(predicate: (d: Dish, r: Restaurant) => boolean): Dish {
  const dish = DISHES.find((d) => predicate(d, restaurantOf(d)));
  if (!dish) throw new Error("dataset has no dish for this test");
  return dish;
}

export interface TokenProfile {
  diet?: string;
  allergens?: string[];
  city?: string;
  budget?: number;
}

export async function newUser(profile: TokenProfile = {}): Promise<string> {
  const res = await fetch(`${BASE}/api/eval/token`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ diet: "nonveg", allergens: [], city: "Bengaluru", ...profile }),
  });
  if (res.status !== 200) throw new Error(`token endpoint returned ${res.status}`);
  const body = (await res.json()) as { token: string };
  return body.token;
}

export interface Reply {
  status: number;
  body: any;
}

export async function call(token: string | null, method: string, path: string, body?: unknown): Promise<Reply> {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { "content-type": "application/json" } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

export const add = (token: string, dish_id: string, quantity = 1) => call(token, "POST", "/api/cart/items", { dish_id, quantity });
export const preview = (token: string, body: unknown = {}) => call(token, "POST", "/api/orders/preview", body);
export const place = (token: string, confirmation_id: string, extra: Record<string, unknown> = {}) =>
  call(token, "POST", "/api/orders", { confirmation_id, ...extra });

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
