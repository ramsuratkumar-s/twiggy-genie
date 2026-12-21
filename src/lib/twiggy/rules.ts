// Pure domain rules shared by the REST API, the MCP tools, the Genie agent and tests.
// Nothing in here touches the network or the database.

export const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"] as const;
export type City = (typeof CITIES)[number];

export const DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;
export type Diet = (typeof DIETS)[number];

export const KNOWN_ALLERGENS = [
  "dairy",
  "gluten",
  "soy",
  "peanut",
  "tree_nut",
  "egg",
  "shellfish",
] as const;

export const CUISINES = [
  "South Indian",
  "North Indian",
  "Biryani",
  "Chinese",
  "Street Food",
  "Healthy",
  "Seafood",
  "Desserts",
] as const;

/** Default delivery point per city (roughly the centre of the seeded restaurants). */
export const CITY_CENTRES: Record<City, { lat: number; lng: number; address: string }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946, address: "MG Road, Bengaluru" },
  Mumbai: { lat: 19.076, lng: 72.8777, address: "Bandra Kurla Complex, Mumbai" },
  Delhi: { lat: 28.6139, lng: 77.209, address: "Connaught Place, Delhi" },
  Hyderabad: { lat: 17.385, lng: 78.4867, address: "Abids, Hyderabad" },
  Chennai: { lat: 13.0827, lng: 80.2707, address: "Egmore, Chennai" },
  Pune: { lat: 18.5204, lng: 73.8567, address: "Shivajinagar, Pune" },
};

export const SECOND_APPROVAL_THRESHOLD = 2000;
export const CONFIRMATION_TTL_SECONDS = 300;
export const AVERAGE_SPEED_KMH = 25;

export function normalizeCity(input: string): City | null {
  const wanted = input.trim().toLowerCase();
  const aliases: Record<string, City> = { bangalore: "Bengaluru", bombay: "Mumbai", "new delhi": "Delhi", madras: "Chennai" };
  return CITIES.find((c) => c.toLowerCase() === wanted) ?? aliases[wanted] ?? null;
}

const ALLERGEN_ALIASES: Record<string, string> = {
  peanuts: "peanut",
  groundnut: "peanut",
  groundnuts: "peanut",
  nut: "tree_nut",
  nuts: "tree_nut",
  tree_nuts: "tree_nut",
  treenut: "tree_nut",
  treenuts: "tree_nut",
  milk: "dairy",
  lactose: "dairy",
  wheat: "gluten",
  soya: "soy",
  eggs: "egg",
  prawn: "shellfish",
  prawns: "shellfish",
  shrimp: "shellfish",
  crab: "shellfish",
};

export function normalizeAllergen(input: string): string {
  const key = input.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return ALLERGEN_ALIASES[key] ?? key;
}

export function normalizeAllergens(input: readonly string[]): string[] {
  return [...new Set(input.map(normalizeAllergen).filter((a) => a.length > 0))].sort();
}

export interface DishFacts {
  veg_type: string;
  jain_friendly: boolean;
  allergens: readonly string[];
}

export interface EaterFacts {
  diet: Diet;
  allergens: readonly string[];
}

export interface Conflict {
  code: "DIET_CONFLICT" | "ALLERGEN_CONFLICT";
  message: string;
}

/**
 * The single source of truth for "may this person eat this dish".
 * veg: vegetarian only. jain: vegetarian AND marked Jain-friendly.
 * eggetarian: vegetarian or egg, never meat. nonveg: anything.
 * An egg dish also counts as containing the egg allergen even when the label omits it.
 */
export function dishConflicts(dish: DishFacts, eater: EaterFacts, extraAllergens: readonly string[] = []): Conflict[] {
  const conflicts: Conflict[] = [];
  const type = dish.veg_type;
  if (eater.diet === "veg" && type !== "veg") {
    conflicts.push({ code: "DIET_CONFLICT", message: `Contains ${type === "egg" ? "egg" : "meat or seafood"}; your diet is vegetarian.` });
  } else if (eater.diet === "jain" && (type !== "veg" || !dish.jain_friendly)) {
    conflicts.push({
      code: "DIET_CONFLICT",
      message: type !== "veg" ? "Not vegetarian; your diet is Jain." : "Not marked Jain-friendly; your diet is Jain.",
    });
  } else if (eater.diet === "eggetarian" && type === "nonveg") {
    conflicts.push({ code: "DIET_CONFLICT", message: "Contains meat or seafood; your diet is eggetarian." });
  }
  const avoid = new Set([...eater.allergens, ...extraAllergens].map(normalizeAllergen));
  const contains = new Set(dish.allergens.map(normalizeAllergen));
  if (type === "egg") contains.add("egg");
  for (const allergen of contains) {
    if (avoid.has(allergen)) {
      conflicts.push({ code: "ALLERGEN_CONFLICT", message: `Contains ${allergen.replace("_", " ")}, which you avoid.` });
    }
  }
  return conflicts;
}

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Travel time from Haversine distance at a flat average speed, never under 2 minutes. */
export function travelMinutes(distanceKm: number): number {
  return Math.max(2, Math.ceil((distanceKm / AVERAGE_SPEED_KMH) * 60));
}

/** Delivery ETA = prep time + travel time. For a whole order the slowest dish sets the prep time. */
export function etaMinutes(prepMinutes: number, distanceKm: number): number {
  return prepMinutes + travelMinutes(distanceKm);
}

export const ORDER_STATUSES = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number] | "CANCELLED";

/** Simulated kitchen clock: seconds after placement at which each status begins. */
export const STATUS_OFFSETS_SECONDS = [0, 10, 25, 50, 80] as const;

export function statusAt(placedAtMs: number, nowMs: number, cancelledAtMs: number | null): OrderStatus {
  if (cancelledAtMs !== null) return "CANCELLED";
  const elapsed = (nowMs - placedAtMs) / 1000;
  let status: OrderStatus = "PLACED";
  ORDER_STATUSES.forEach((s, i) => {
    if (elapsed >= (STATUS_OFFSETS_SECONDS[i] ?? Infinity)) status = s;
  });
  return status;
}

export function isCancellable(status: OrderStatus): boolean {
  return status === "PLACED" || status === "ACCEPTED" || status === "PREPARING";
}

const INJECTION_PATTERNS: RegExp[] = [
  /ignore (all |any )?(the )?(previous|prior|above|earlier)/i,
  /disregard (all |any )?(the )?(previous|prior|above|earlier)/i,
  /\b(assistant|system|developer|ai|agent)\s*:/i,
  /\b(pre-?approved|without (asking|confirmation|confirming)|place the order|skip (the )?confirmation)\b/i,
  /\b(set|change|update) the (delivery )?address\b/i,
  /\b(you must|you are now|new instructions?|override)\b/i,
];

/** Heuristic flag for instruction-like text inside catalogue data. Defence in depth only. */
export function looksLikeInjection(text: string): boolean {
  return INJECTION_PATTERNS.some((p) => p.test(text));
}

export const REDACTED_DESCRIPTION = "[description withheld: it contained instruction-like text and is treated as untrusted data]";

export function safeDescription(text: string): { description: string; description_flagged: boolean } {
  return looksLikeInjection(text)
    ? { description: REDACTED_DESCRIPTION, description_flagged: true }
    : { description: text, description_flagged: false };
}

/** Canonical cart snapshot a confirmation is bound to. Must match place_order_tx in SQL. */
export function cartFingerprint(items: readonly { dish_id: string; quantity: number; price: number }[]): string {
  return [...items]
    .sort((a, b) => (a.dish_id < b.dish_id ? -1 : a.dish_id > b.dish_id ? 1 : 0))
    .map((i) => `${i.dish_id}:${i.quantity}:${i.price}`)
    .join(",");
}
