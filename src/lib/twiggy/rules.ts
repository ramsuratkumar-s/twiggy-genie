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

// ---------- chat approval ----------
// The chat agent may only place an order when the app itself, not the model, finds the
// user's approval. MCP clients are not affected: they use the confirmation_id as before.

/** Phrases that say yes on their own. "ok" or "sure" alone are not enough. */
const YES_PHRASES = [
  "yes", "yeah", "yep", "yup", "confirm", "confirmed", "i confirm", "approve", "approved", "i approve",
  "place it", "place the order", "place order", "place my order", "place this order", "order it", "go ahead", "do it",
  "haan", "haanji", "haan ji", "han ji", "ha ji", "confirm karo", "confirm kar do", "kar do", "kardo",
  "order kar do", "order kardo", "place kar do", "order kar dijiye",
  "हाँ", "हां", "कन्फर्म", "कन्फर्म करो", "कन्फर्म कर दो", "कर दो", "ऑर्डर कर दो", "ऑर्डर कर दीजिए",
  "ஆம்", "ஆமாம்", "உறுதி செய்", "உறுதி செய்யுங்கள்", "ஆர்டர் செய்", "ஆர்டர் செய்யுங்கள்",
];
/** Words that may accompany a yes without changing its meaning. */
const YES_FILLERS = [
  "please", "pls", "plz", "now", "genie", "thanks", "thank you", "ok", "okay", "sure", "ji", "theek hai", "thik hai",
  "it", "the order", "my order", "this order", "for me", "जी", "ठीक है", "प्लीज़", "தயவுசெய்து",
];

/**
 * True only when the WHOLE message is a plain yes. Anything else in it (a negation, an
 * edit, a question, another request) makes it not an approval. The previewed total may be
 * repeated ("yes, place it for ₹2,401"); any other amount is not accepted.
 */
export function isExplicitApproval(message: string, total?: number): boolean {
  let text = message.normalize("NFC").trim().toLowerCase();
  if (!text || text.length > 80 || text.includes("?")) return false;
  if (total !== undefined) {
    const amount = `(?:${total}|${total.toLocaleString("en-IN")})`;
    text = text.replace(new RegExp(`(?:for )?(?:₹|rs\\.? )\\s?${amount}(?![\\d,])`), " ");
  }
  const words = text.replace(/(?:👍|✅|🙏)/gu, " ").replace(/[.,!;:…।—–-]/g, " ").split(/\s+/).filter(Boolean);
  const yes = new Set(YES_PHRASES.map((p) => p.normalize("NFC")));
  const filler = new Set(YES_FILLERS.map((p) => p.normalize("NFC")));
  // reach[i] = the best way to read the first i words: 0 not readable, 1 fillers only, 2 has a yes.
  const reach: number[] = [1, ...words.map(() => 0)];
  for (let i = 0; i < words.length; i++) {
    const so_far = reach[i] ?? 0;
    if (so_far === 0) continue;
    for (let j = i + 1; j <= Math.min(words.length, i + 3); j++) {
      const phrase = words.slice(i, j).join(" ");
      const next = yes.has(phrase) ? 2 : filler.has(phrase) ? so_far : 0;
      if (next > (reach[j] ?? 0)) reach[j] = next;
    }
  }
  return reach[words.length] === 2;
}

export interface ApprovalTurn {
  user: string;
  tools: readonly { name: string; ok: boolean; args: Record<string, unknown>; result: unknown }[];
  /** The turn broke off; nothing shown in or before it can be approved by the next message. */
  failed?: boolean;
}

export interface PendingApproval {
  confirmation_id: string;
  total: number;
  /** "second": the server already asked for a second approval of this same preview. */
  stage: "first" | "second";
}

function previewsIn(turn: ApprovalTurn | undefined): PendingApproval[] {
  if (!turn || turn.failed) return [];
  return turn.tools.flatMap((t) => {
    if (!t.ok || t.name !== "preview_order") return [];
    const r = (t.result ?? {}) as { confirmation_id?: unknown; total?: unknown };
    return typeof r.confirmation_id === "string" && typeof r.total === "number"
      ? [{ confirmation_id: r.confirmation_id, total: r.total, stage: "first" as const }]
      : [];
  });
}

/**
 * The one preview the user's NEXT message could approve, from this user's own earlier
 * turns. Only what the latest turn put in front of them counts.
 */
export function pendingApproval(turns: readonly ApprovalTurn[]): PendingApproval | null {
  const last = turns[turns.length - 1];
  if (!last || last.failed || last.tools.some((t) => t.ok && t.name === "place_order")) return null;
  const shown = previewsIn(last).pop();
  if (shown) return shown;
  // Second approval: the latest turn was a plain yes that the server answered with
  // SECOND_APPROVAL_REQUIRED, for the preview shown in the turn just before it.
  const asked = last.tools.find(
    (t) => !t.ok && t.name === "place_order" && (t.result as { error?: { code?: string } } | null)?.error?.code === "SECOND_APPROVAL_REQUIRED",
  );
  if (!asked) return null;
  const preview = previewsIn(turns[turns.length - 2]).pop();
  if (!preview || preview.confirmation_id !== asked.args["confirmation_id"] || !isExplicitApproval(last.user, preview.total)) return null;
  return { ...preview, stage: "second" };
}

export type ChatPlacement =
  | { allow: true; confirmation_id: string; second_approval: boolean }
  | { allow: false; code: "APPROVAL_REQUIRED"; message: string };

/** Decides a place_order the model wants to make. Its own second_approval flag is ignored. */
export function chatPlacement(userText: string, history: readonly ApprovalTurn[], confirmationId: unknown): ChatPlacement {
  const refuse = (why: string): ChatPlacement => ({
    allow: false,
    code: "APPROVAL_REQUIRED",
    message: `Not placed: ${why} Apply any change the user asked for, call preview_order, and ask them to reply "yes" to place it.`,
  });
  const pending = pendingApproval(history);
  if (!pending) return refuse("there is no order preview from your previous reply waiting for approval.");
  if (confirmationId !== pending.confirmation_id) return refuse("that confirmation is not the one the user was last shown.");
  if (!isExplicitApproval(userText, pending.total)) return refuse("the user's message is not a plain yes.");
  return { allow: true, confirmation_id: pending.confirmation_id, second_approval: pending.stage === "second" };
}
