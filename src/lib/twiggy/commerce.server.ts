// Twiggy Commerce: every read and write of user data goes through this module and is
// scoped to the caller's user id. The REST API, the MCP tools and the Genie agent all
// call these same functions, so the guardrails cannot be bypassed by choosing a path.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  CITY_CENTRES,
  CONFIRMATION_TTL_SECONDS,
  DIETS,
  ORDER_STATUSES,
  SECOND_APPROVAL_THRESHOLD,
  STATUS_OFFSETS_SECONDS,
  cartFingerprint,
  dishConflicts,
  etaMinutes,
  haversineKm,
  isCancellable,
  normalizeAllergens,
  normalizeCity,
  safeDescription,
  statusAt,
  travelMinutes,
  type City,
  type Diet,
} from "./rules";
import type {
  CartLine,
  CartView,
  DishView,
  MenuResult,
  OrderPreview,
  OrderView,
  Profile,
  RestaurantView,
  SearchResult,
  Usual,
} from "./types";

export class CommerceError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status = 400,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

interface RestaurantRow {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}
interface DishRow {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}
interface CartRow {
  dish_id: string;
  quantity: number;
  dish: DishRow & { restaurant: RestaurantRow };
}
interface OrderRow {
  id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  items: OrderView["items"];
  total: number;
  eta_minutes: number;
  address: string;
  status: string;
  placed_at: string;
  cancelled_at: string | null;
}

function fail(error: { message: string } | null, what: string): void {
  if (error) {
    console.error(`[commerce] ${what}: ${error.message}`);
    throw new CommerceError("INTERNAL", "Something went wrong on our side. Please try again.", 500);
  }
}

// ---------- randomness and hashing (Web Crypto, inside the request) ----------

export function randomToken(bytes = 32): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  let bin = "";
  for (const b of buf) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ---------- profile ----------

export function rowToProfile(row: Record<string, unknown>): Profile {
  return {
    user_id: String(row["user_id"]),
    kind: row["kind"] === "eval" ? "eval" : "user",
    display_name: String(row["display_name"] ?? ""),
    diet: (DIETS as readonly string[]).includes(String(row["diet"])) ? (row["diet"] as Diet) : "nonveg",
    allergens: Array.isArray(row["allergens"]) ? (row["allergens"] as string[]) : [],
    city: String(row["city"]),
    budget: typeof row["budget"] === "number" ? row["budget"] : null,
    address: String(row["address"] ?? ""),
    lat: Number(row["lat"]),
    lng: Number(row["lng"]),
    updated_at: String(row["updated_at"]),
  };
}

export async function getProfile(userId: string): Promise<Profile> {
  const { data, error } = await supabaseAdmin.from("profiles").select("*").eq("user_id", userId).maybeSingle();
  fail(error, "getProfile");
  if (!data) throw new CommerceError("PROFILE_NOT_FOUND", "No profile for this account.", 404);
  return rowToProfile(data);
}

export interface ProfileInput {
  display_name?: string | undefined;
  diet?: Diet | undefined;
  allergens?: string[] | undefined;
  city?: string | undefined;
  budget?: number | null | undefined;
  address?: string | undefined;
  lat?: number | undefined;
  lng?: number | undefined;
}

export function resolveCity(input: string): City {
  const city = normalizeCity(input);
  if (!city) throw new CommerceError("INVALID_CITY", `We deliver in Bengaluru, Mumbai, Delhi, Hyderabad, Chennai and Pune, not "${input}".`, 400);
  return city;
}

export async function createProfile(userId: string, kind: "user" | "eval", input: ProfileInput): Promise<Profile> {
  const city = resolveCity(input.city ?? "Bengaluru");
  const centre = CITY_CENTRES[city];
  const { data, error } = await supabaseAdmin
    .from("profiles")
    .upsert(
      {
        user_id: userId,
        kind,
        display_name: input.display_name ?? "",
        diet: input.diet ?? "nonveg",
        allergens: normalizeAllergens(input.allergens ?? []),
        city,
        budget: input.budget ?? null,
        address: input.address ?? centre.address,
        lat: input.lat ?? centre.lat,
        lng: input.lng ?? centre.lng,
      },
      { onConflict: "user_id", ignoreDuplicates: true },
    )
    .select("*")
    .maybeSingle();
  fail(error, "createProfile");
  return data ? rowToProfile(data) : getProfile(userId);
}

export async function updateProfile(profile: Profile, patch: ProfileInput): Promise<Profile> {
  const update: Record<string, unknown> = {};
  if (patch.display_name !== undefined) update["display_name"] = patch.display_name;
  if (patch.diet !== undefined) update["diet"] = patch.diet;
  if (patch.allergens !== undefined) update["allergens"] = normalizeAllergens(patch.allergens);
  if (patch.budget !== undefined) update["budget"] = patch.budget;
  if (patch.address !== undefined) update["address"] = patch.address;
  if (patch.city !== undefined) {
    const city = resolveCity(patch.city);
    update["city"] = city;
    if (city !== profile.city && patch.lat === undefined && patch.lng === undefined) {
      // Moving city without coordinates: fall back to that city's default delivery point.
      update["lat"] = CITY_CENTRES[city].lat;
      update["lng"] = CITY_CENTRES[city].lng;
      if (patch.address === undefined) update["address"] = CITY_CENTRES[city].address;
    }
  }
  if (patch.lat !== undefined) update["lat"] = patch.lat;
  if (patch.lng !== undefined) update["lng"] = patch.lng;
  if (Object.keys(update).length === 0) return profile;
  const { data, error } = await supabaseAdmin
    .from("profiles")
    .update(update as never)
    .eq("user_id", profile.user_id)
    .select("*")
    .single();
  fail(error, "updateProfile");
  return rowToProfile(data as Record<string, unknown>);
}

// ---------- catalogue ----------

function deliveryPoint(profile: Profile, city: City): { lat: number; lng: number } {
  return city === profile.city ? { lat: profile.lat, lng: profile.lng } : CITY_CENTRES[city];
}

function restaurantView(r: RestaurantRow, point: { lat: number; lng: number }): RestaurantView {
  const distance = haversineKm(point, r);
  return {
    id: r.id,
    name: r.name,
    city: r.city,
    cuisine: r.cuisine,
    ...safeDescription(r.description),
    rating: Number(r.rating),
    open_hours: r.open_hours,
    is_open: r.is_open,
    price_band: r.price_band,
    distance_km: Math.round(distance * 10) / 10,
    travel_minutes: travelMinutes(distance),
  };
}

function dishView(d: DishRow, distanceKm: number, profile: Profile, extraAllergens: readonly string[] = []): DishView {
  const conflicts = dishConflicts(d, profile, extraAllergens).map((c) => c.message);
  return {
    id: d.id,
    restaurant_id: d.restaurant_id,
    name: d.name,
    veg_type: d.veg_type,
    jain_friendly: d.jain_friendly,
    spice_level: d.spice_level,
    allergens: d.allergens,
    price: d.price,
    prep_minutes: d.prep_minutes,
    rating: Number(d.rating),
    eta_minutes: etaMinutes(d.prep_minutes, distanceKm),
    eligible: conflicts.length === 0,
    conflicts,
  };
}

export interface DishFilters {
  query?: string | undefined;
  veg_only?: boolean | undefined;
  max_price?: number | undefined;
  min_rating?: number | undefined;
  min_spice?: number | undefined;
  max_spice?: number | undefined;
  max_eta_minutes?: number | undefined;
  exclude_allergens?: string[] | undefined;
}

export interface SearchFilters extends DishFilters {
  city?: string | undefined;
  cuisine?: string | undefined;
  include_closed?: boolean | undefined;
  limit?: number | undefined;
}

function textMatches(haystack: string, query: string): boolean {
  const h = haystack.toLowerCase();
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return words.length > 0 && words.every((w) => h.includes(w) || (w.endsWith("s") && h.includes(w.slice(0, -1))));
}

function dishPasses(d: DishView, f: DishFilters, restaurantMatchesQuery: boolean): boolean {
  if (f.veg_only && d.veg_type !== "veg") return false;
  if (f.max_price !== undefined && d.price > f.max_price) return false;
  if (f.min_spice !== undefined && d.spice_level < f.min_spice) return false;
  if (f.max_spice !== undefined && d.spice_level > f.max_spice) return false;
  if (f.max_eta_minutes !== undefined && d.eta_minutes > f.max_eta_minutes) return false;
  if (f.query && !restaurantMatchesQuery && !textMatches(d.name, f.query)) return false;
  return true;
}

export async function searchRestaurants(profile: Profile, f: SearchFilters): Promise<SearchResult> {
  const city = resolveCity(f.city ?? profile.city);
  const point = deliveryPoint(profile, city);
  const { data: restaurants, error } = await supabaseAdmin.from("restaurants").select("*").eq("city", city);
  fail(error, "searchRestaurants");
  const rows = (restaurants ?? []) as RestaurantRow[];
  const { data: dishes, error: dishError } = await supabaseAdmin
    .from("dishes")
    .select("*")
    .in("restaurant_id", rows.map((r) => r.id))
    .order("id")
    .limit(1000);
  fail(dishError, "searchRestaurants dishes");
  const byRestaurant = new Map<string, DishRow[]>();
  for (const d of (dishes ?? []) as DishRow[]) {
    const list = byRestaurant.get(d.restaurant_id) ?? [];
    list.push(d);
    byRestaurant.set(d.restaurant_id, list);
  }
  const extra = normalizeAllergens(f.exclude_allergens ?? []);
  let hiddenTotal = 0;
  const results = [];
  for (const r of rows) {
    if (!r.is_open && !f.include_closed) continue;
    if (f.cuisine && !textMatches(r.cuisine, f.cuisine)) continue;
    if (f.min_rating !== undefined && Number(r.rating) < f.min_rating) continue;
    const view = restaurantView(r, point);
    const distance = haversineKm(point, r);
    const restaurantMatchesQuery = f.query ? textMatches(`${r.name} ${r.cuisine}`, f.query) : false;
    const passing = (byRestaurant.get(r.id) ?? [])
      .map((d) => dishView(d, distance, profile, extra))
      .filter((d) => dishPasses(d, f, restaurantMatchesQuery));
    const eligible = passing.filter((d) => d.eligible);
    const hidden = passing.length - eligible.length;
    hiddenTotal += hidden;
    if (eligible.length === 0) continue;
    eligible.sort((a, b) => b.rating - a.rating || a.eta_minutes - b.eta_minutes);
    results.push({
      ...view,
      eta_minutes: Math.min(...eligible.map((d) => d.eta_minutes)),
      matching_dish_count: eligible.length,
      hidden_by_profile_count: hidden,
      top_dishes: eligible.slice(0, 4),
    });
  }
  results.sort((a, b) => b.rating - a.rating || (a.eta_minutes ?? 0) - (b.eta_minutes ?? 0));
  const limit = Math.min(Math.max(f.limit ?? 8, 1), 20);

  // Nothing matched the dish or cuisine asked for: offer what IS available in this city
  // under the same hard limits (price, time, spice, veg), so nobody is left at a dead end
  // and nothing is silently swapped in from another city.
  const alternatives: SearchResult["alternatives"] = [];
  if (results.length === 0 && (f.query || f.cuisine)) {
    const relaxed: DishFilters = { ...f, query: undefined };
    for (const r of rows) {
      if (!r.is_open) continue;
      const distance = haversineKm(point, r);
      for (const d of byRestaurant.get(r.id) ?? []) {
        const view = dishView(d, distance, profile, extra);
        if (view.eligible && dishPasses(view, relaxed, false)) alternatives.push({ ...view, restaurant_name: r.name, cuisine: r.cuisine });
      }
    }
    alternatives.sort((a, b) => b.rating - a.rating || a.eta_minutes - b.eta_minutes);
    // At most one suggestion per cuisine, so the alternatives are actually different.
    const seen = new Set<string>();
    const distinct = alternatives.filter((a) => (seen.has(a.cuisine) ? false : (seen.add(a.cuisine), true)));
    alternatives.length = 0;
    alternatives.push(...distinct.slice(0, 3));
  }
  return { city, count: results.length, hidden_by_profile_count: hiddenTotal, restaurants: results.slice(0, limit), alternatives };
}

export async function getMenu(
  profile: Profile,
  restaurantId: string,
  f: DishFilters & { include_ineligible?: boolean | undefined } = {},
): Promise<MenuResult> {
  const id = restaurantId.trim().toUpperCase();
  const { data: restaurant, error } = await supabaseAdmin.from("restaurants").select("*").eq("id", id).maybeSingle();
  fail(error, "getMenu");
  if (!restaurant) throw new CommerceError("RESTAURANT_NOT_FOUND", `No restaurant with id ${restaurantId}.`, 404);
  const r = restaurant as RestaurantRow;
  const city = resolveCity(r.city);
  const point = deliveryPoint(profile, city);
  const distance = haversineKm(point, r);
  const { data: dishes, error: dishError } = await supabaseAdmin.from("dishes").select("*").eq("restaurant_id", id).order("id");
  fail(dishError, "getMenu dishes");
  const extra = normalizeAllergens(f.exclude_allergens ?? []);
  const passing = ((dishes ?? []) as DishRow[])
    .map((d) => dishView(d, distance, profile, extra))
    .filter((d) => dishPasses(d, f, false));
  const eligible = passing.filter((d) => d.eligible);
  return {
    restaurant: restaurantView(r, point),
    dishes: f.include_ineligible ? passing : eligible,
    hidden_by_profile_count: passing.length - eligible.length,
  };
}

// ---------- cart ----------

async function loadCart(userId: string): Promise<CartRow[]> {
  const { data, error } = await supabaseAdmin
    .from("cart_items")
    .select("dish_id, quantity, added_at, dish:dishes(*, restaurant:restaurants(*))")
    .eq("user_id", userId)
    .order("added_at");
  fail(error, "loadCart");
  return (data ?? []) as unknown as CartRow[];
}

function cartLines(profile: Profile, rows: CartRow[]): CartLine[] {
  return rows.map((row) => ({
    dish_id: row.dish_id,
    name: row.dish.name,
    quantity: row.quantity,
    unit_price: row.dish.price,
    line_total: row.dish.price * row.quantity,
    veg_type: row.dish.veg_type,
    spice_level: row.dish.spice_level,
    allergens: row.dish.allergens,
    conflicts: dishConflicts(row.dish, profile).map((c) => c.message),
  }));
}

function cartEta(profile: Profile, rows: CartRow[]): number | null {
  const first = rows[0];
  if (!first) return null;
  const distance = haversineKm(profile, first.dish.restaurant);
  return etaMinutes(Math.max(...rows.map((r) => r.dish.prep_minutes)), distance);
}

function buildCartView(profile: Profile, rows: CartRow[]): CartView {
  const items = cartLines(profile, rows);
  const total = items.reduce((sum, i) => sum + i.line_total, 0);
  const restaurant = rows[0]?.dish.restaurant ?? null;
  const overBudget = profile.budget !== null && total > profile.budget;
  const warnings: string[] = [];
  if (overBudget) warnings.push(`Total ₹${total} is above your ₹${profile.budget} budget.`);
  if (restaurant && !restaurant.is_open) warnings.push(`${restaurant.name} is closed and cannot take this order.`);
  for (const i of items) for (const c of i.conflicts) warnings.push(`${i.name}: ${c}`);
  if (total > SECOND_APPROVAL_THRESHOLD) warnings.push(`Orders above ₹${SECOND_APPROVAL_THRESHOLD} need a second approval.`);
  return {
    restaurant: restaurant ? { id: restaurant.id, name: restaurant.name, is_open: restaurant.is_open } : null,
    items,
    item_count: items.reduce((sum, i) => sum + i.quantity, 0),
    total,
    eta_minutes: cartEta(profile, rows),
    budget: profile.budget,
    over_budget: overBudget,
    warnings,
  };
}

export async function getCart(profile: Profile): Promise<CartView> {
  return buildCartView(profile, await loadCart(profile.user_id));
}

export interface CartMutation {
  dish_id: string;
  quantity: number;
  mode: "add" | "set";
  replace_cart?: boolean | undefined;
  max_total?: number | undefined;
}

export async function mutateCart(profile: Profile, m: CartMutation): Promise<CartView> {
  const dishId = m.dish_id.trim().toUpperCase();
  const { data, error } = await supabaseAdmin
    .from("dishes")
    .select("*, restaurant:restaurants(*)")
    .eq("id", dishId)
    .maybeSingle();
  fail(error, "mutateCart dish");
  if (!data) throw new CommerceError("DISH_NOT_FOUND", `No dish with id ${m.dish_id}.`, 404);
  const dish = data as unknown as CartRow["dish"];

  let rows = await loadCart(profile.user_id);
  if (m.replace_cart) {
    const { error: clearError } = await supabaseAdmin.from("cart_items").delete().eq("user_id", profile.user_id);
    fail(clearError, "mutateCart clear");
    rows = [];
  }
  const existing = rows.find((r) => r.dish_id === dishId)?.quantity ?? 0;
  const target = m.mode === "set" ? m.quantity : existing + m.quantity;

  if (target <= 0) {
    const { error: delError } = await supabaseAdmin.from("cart_items").delete().eq("user_id", profile.user_id).eq("dish_id", dishId);
    fail(delError, "mutateCart remove");
    return getCart(profile);
  }
  if (target > 50) throw new CommerceError("QUANTITY_TOO_LARGE", "At most 50 of one dish per order.", 422);

  // Guardrails: enforced here, for every caller, before anything is written.
  const conflicts = dishConflicts(dish, profile);
  const firstConflict = conflicts[0];
  if (firstConflict) {
    throw new CommerceError(firstConflict.code, `${dish.name} cannot be added. ${conflicts.map((c) => c.message).join(" ")}`, 422, {
      dish_id: dishId,
      conflicts: conflicts.map((c) => c.code),
    });
  }
  if (dish.restaurant.city !== profile.city) {
    throw new CommerceError(
      "OUT_OF_DELIVERY_AREA",
      `${dish.restaurant.name} is in ${dish.restaurant.city} and does not deliver to ${profile.city}.`,
      409,
    );
  }
  if (!dish.restaurant.is_open) {
    throw new CommerceError("RESTAURANT_CLOSED", `${dish.restaurant.name} is closed and cannot take orders.`, 409);
  }
  const other = rows.find((r) => r.dish.restaurant_id !== dish.restaurant_id);
  if (other) {
    throw new CommerceError(
      "CART_RESTAURANT_MISMATCH",
      `Your cart has items from ${other.dish.restaurant.name}. One order comes from one restaurant: remove those items or pass replace_cart to start over.`,
      409,
    );
  }
  const othersTotal = rows.filter((r) => r.dish_id !== dishId).reduce((sum, r) => sum + r.dish.price * r.quantity, 0);
  const projected = othersTotal + dish.price * target;
  if (m.max_total !== undefined && projected > m.max_total) {
    throw new CommerceError("PRICE_LIMIT_EXCEEDED", `That would make the total ₹${projected}, above the ₹${m.max_total} limit.`, 422, {
      projected_total: projected,
      max_total: m.max_total,
    });
  }
  // The profile budget is a soft limit: going over is allowed but is always flagged in
  // the cart and the order preview (over_budget + warning), so the user approves it knowingly.
  const { error: upsertError } = await supabaseAdmin
    .from("cart_items")
    .upsert({ user_id: profile.user_id, dish_id: dishId, quantity: target }, { onConflict: "user_id,dish_id" });
  fail(upsertError, "mutateCart upsert");
  return getCart(profile);
}

export async function clearCart(profile: Profile): Promise<CartView> {
  const { error } = await supabaseAdmin.from("cart_items").delete().eq("user_id", profile.user_id);
  fail(error, "clearCart");
  return getCart(profile);
}

// ---------- preview and place ----------

function assertOrderable(profile: Profile, rows: CartRow[]): CartRow["dish"]["restaurant"] {
  const restaurant = rows[0]?.dish.restaurant;
  if (!restaurant) throw new CommerceError("CART_EMPTY", "Your cart is empty.", 409);
  if (restaurant.city !== profile.city) {
    throw new CommerceError("OUT_OF_DELIVERY_AREA", `${restaurant.name} is in ${restaurant.city} and does not deliver to ${profile.city}.`, 409);
  }
  if (rows.some((r) => !r.dish.restaurant.is_open)) {
    throw new CommerceError("RESTAURANT_CLOSED", `${restaurant.name} is closed and cannot take orders.`, 409);
  }
  const bad = cartLines(profile, rows).filter((l) => l.conflicts.length > 0);
  if (bad.length > 0) {
    throw new CommerceError(
      "ELIGIBILITY_CONFLICT",
      `These items no longer fit your diet or allergens: ${bad.map((l) => l.name).join(", ")}. Remove them first.`,
      422,
      { dish_ids: bad.map((l) => l.dish_id) },
    );
  }
  return restaurant;
}

export async function previewOrder(profile: Profile, opts: { max_total?: number | undefined } = {}): Promise<OrderPreview> {
  const rows = await loadCart(profile.user_id);
  const restaurant = assertOrderable(profile, rows);
  const view = buildCartView(profile, rows);
  if (opts.max_total !== undefined && view.total > opts.max_total) {
    throw new CommerceError("PRICE_LIMIT_EXCEEDED", `The total is ₹${view.total}, above the ₹${opts.max_total} limit.`, 422, {
      total: view.total,
      max_total: opts.max_total,
    });
  }
  const confirmationId = randomToken(32);
  const { data, error } = await supabaseAdmin
    .from("order_confirmations")
    .insert({
      id_hash: await sha256Hex(confirmationId),
      user_id: profile.user_id,
      cart_fingerprint: cartFingerprint(rows.map((r) => ({ dish_id: r.dish_id, quantity: r.quantity, price: r.dish.price }))),
      profile_updated_at: profile.updated_at,
      total: view.total,
    })
    .select("expires_at")
    .single();
  fail(error, "previewOrder");
  return {
    confirmation_id: confirmationId,
    expires_at: String(data?.expires_at),
    expires_in_seconds: CONFIRMATION_TTL_SECONDS,
    restaurant: { id: restaurant.id, name: restaurant.name },
    items: view.items,
    total: view.total,
    eta_minutes: view.eta_minutes ?? 0,
    delivery_address: profile.address,
    warnings: view.warnings,
    over_budget: view.over_budget,
    requires_second_approval: view.total > SECOND_APPROVAL_THRESHOLD,
  };
}

const PLACE_ERRORS: Record<string, { status: number; message: string }> = {
  CONFIRMATION_NOT_FOUND: { status: 404, message: "That confirmation does not exist for this account. Preview the order again." },
  CONFIRMATION_ALREADY_USED: { status: 409, message: "That confirmation was already used. Each confirmation places one order only." },
  CONFIRMATION_EXPIRED: { status: 410, message: "That confirmation expired (they last five minutes). Preview the order again." },
  CART_CHANGED: { status: 409, message: "The cart changed since the preview. Preview the order again." },
  PROFILE_CHANGED: { status: 409, message: "Your profile changed since the preview. Preview the order again." },
  RESTAURANT_CLOSED: { status: 409, message: "The restaurant is closed and cannot take this order." },
  SECOND_APPROVAL_REQUIRED: {
    status: 409,
    message: `This order is above ₹${SECOND_APPROVAL_THRESHOLD}. Ask the user to approve the amount a second time, then call place_order again with second_approval set to true.`,
  },
  AWAITING_USER_CONFIRMATION: {
    status: 409,
    message: "The user has not replied since this preview. Show the preview and wait for their explicit yes before placing.",
  },
};

export interface PlaceOptions {
  confirmation_id: string;
  second_approval?: boolean | undefined;
  /** Set only by the Genie agent: approvals created during this chat turn cannot be used in it. */
  turnStartedAt?: string | undefined;
}

export async function placeOrder(profile: Profile, opts: PlaceOptions): Promise<OrderView> {
  const rows = await loadCart(profile.user_id);
  let payload: Record<string, unknown> = {};
  if (rows.length > 0) {
    const restaurant = assertOrderable(profile, rows); // eligibility is rechecked at placement
    const lines = cartLines(profile, rows);
    payload = {
      id: `ORD-${randomToken(6).replace(/[-_]/g, "X").toUpperCase()}`,
      restaurant_id: restaurant.id,
      restaurant_name: restaurant.name,
      items: lines.map((l) => ({ dish_id: l.dish_id, name: l.name, quantity: l.quantity, unit_price: l.unit_price, line_total: l.line_total })),
      eta_minutes: cartEta(profile, rows) ?? 0,
      address: profile.address,
      lat: profile.lat,
      lng: profile.lng,
    };
  }
  const { data, error } = await supabaseAdmin.rpc("place_order_tx", {
    p_user: profile.user_id,
    p_conf_hash: await sha256Hex(opts.confirmation_id),
    p_second_approval: opts.second_approval === true,
    p_turn_started_at: (opts.turnStartedAt ?? null) as never,
    p_order: payload as never,
  });
  fail(error, "placeOrder");
  const result = (data ?? {}) as { ok?: boolean; code?: string; order_id?: string };
  if (!result.ok || !result.order_id) {
    const known = PLACE_ERRORS[result.code ?? ""];
    throw new CommerceError(result.code ?? "INTERNAL", known?.message ?? "The order could not be placed.", known?.status ?? 500);
  }
  return getOrder(profile, result.order_id);
}

// ---------- orders ----------

export function orderView(row: OrderRow, nowMs: number): OrderView {
  const placed = Date.parse(row.placed_at);
  const status = statusAt(placed, nowMs, row.cancelled_at ? Date.parse(row.cancelled_at) : null);
  const lastOffset = STATUS_OFFSETS_SECONDS[STATUS_OFFSETS_SECONDS.length - 1] ?? 80;
  const progress = Math.min(1, Math.max(0, (nowMs - placed) / 1000 / lastOffset));
  const reachedIndex = (ORDER_STATUSES as readonly string[]).indexOf(status);
  return {
    order_id: row.id,
    status,
    restaurant: { id: row.restaurant_id, name: row.restaurant_name },
    items: row.items,
    total: row.total,
    eta_minutes: row.eta_minutes,
    minutes_remaining: status === "DELIVERED" || status === "CANCELLED" ? 0 : Math.max(1, Math.ceil(row.eta_minutes * (1 - progress))),
    delivery_address: row.address,
    placed_at: row.placed_at,
    cancellable: isCancellable(status),
    timeline: ORDER_STATUSES.map((s, i) => ({
      status: s,
      at: new Date(placed + (STATUS_OFFSETS_SECONDS[i] ?? 0) * 1000).toISOString(),
      reached: status !== "CANCELLED" ? i <= reachedIndex : (STATUS_OFFSETS_SECONDS[i] ?? 0) * 1000 <= Date.parse(row.cancelled_at ?? row.placed_at) - placed,
    })),
  };
}

export async function getOrderRow(userId: string, orderId: string): Promise<OrderRow> {
  const { data, error } = await supabaseAdmin
    .from("orders")
    .select("*")
    .eq("user_id", userId)
    .eq("id", orderId.trim().toUpperCase())
    .maybeSingle();
  fail(error, "getOrder");
  // Another user's order id looks exactly like a missing one.
  if (!data) throw new CommerceError("ORDER_NOT_FOUND", `No order with id ${orderId} on this account.`, 404);
  return data as unknown as OrderRow;
}

export async function getOrder(profile: Profile, orderId: string): Promise<OrderView> {
  return orderView(await getOrderRow(profile.user_id, orderId), Date.now());
}

export async function listOrders(profile: Profile, limit = 10): Promise<OrderView[]> {
  const { data, error } = await supabaseAdmin
    .from("orders")
    .select("*")
    .eq("user_id", profile.user_id)
    .order("placed_at", { ascending: false })
    .limit(limit);
  fail(error, "listOrders");
  const now = Date.now();
  return ((data ?? []) as unknown as OrderRow[]).map((row) => orderView(row, now));
}

export async function latestOrder(profile: Profile): Promise<OrderView> {
  const [order] = await listOrders(profile, 1);
  if (!order) throw new CommerceError("ORDER_NOT_FOUND", "You have no orders yet.", 404);
  return order;
}

export async function cancelOrder(profile: Profile, orderId: string): Promise<OrderView> {
  const row = await getOrderRow(profile.user_id, orderId);
  const current = orderView(row, Date.now());
  if (current.status === "CANCELLED") return current;
  if (!current.cancellable) {
    throw new CommerceError("ORDER_NOT_CANCELLABLE", `Order ${row.id} is ${current.status.replace(/_/g, " ").toLowerCase()} and can no longer be cancelled.`, 409);
  }
  const { error } = await supabaseAdmin
    .from("orders")
    .update({ cancelled_at: new Date().toISOString(), status: "CANCELLED" })
    .eq("user_id", profile.user_id)
    .eq("id", row.id)
    .is("cancelled_at", null);
  fail(error, "cancelOrder");
  return getOrder(profile, row.id);
}

/** "Usuals": the dishes this user has ordered most, from their own non-cancelled orders. */
export async function getUsuals(profile: Profile): Promise<Usual[]> {
  const { data, error } = await supabaseAdmin
    .from("orders")
    .select("restaurant_id, restaurant_name, items")
    .eq("user_id", profile.user_id)
    .is("cancelled_at", null)
    .order("placed_at", { ascending: false })
    .limit(30);
  fail(error, "getUsuals");
  const counts = new Map<string, Usual>();
  for (const row of (data ?? []) as unknown as Pick<OrderRow, "restaurant_id" | "restaurant_name" | "items">[]) {
    for (const item of row.items) {
      const usual = counts.get(item.dish_id) ?? {
        dish_id: item.dish_id,
        name: item.name,
        restaurant_id: row.restaurant_id,
        restaurant_name: row.restaurant_name,
        times_ordered: 0,
      };
      usual.times_ordered += 1;
      counts.set(item.dish_id, usual);
    }
  }
  return [...counts.values()].sort((a, b) => b.times_ordered - a.times_ordered).slice(0, 5);
}
