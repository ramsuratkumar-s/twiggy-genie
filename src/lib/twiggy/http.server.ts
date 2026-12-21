import { z } from "zod";
import { authenticate } from "./auth.server";
import { CommerceError } from "./commerce.server";
import type { Profile } from "./types";

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

export function errorResponse(error: unknown): Response {
  if (error instanceof CommerceError) {
    return json({ error: { code: error.code, message: error.message, ...(error.details ? { details: error.details } : {}) } }, error.status);
  }
  if (error instanceof z.ZodError) {
    return json({ error: { code: "INVALID_INPUT", message: error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ") } }, 400);
  }
  console.error("[api] unexpected error", error);
  return json({ error: { code: "INTERNAL", message: "Something went wrong on our side. Please try again." } }, 500);
}

export function unauthorized(): Response {
  return new Response(JSON.stringify({ error: { code: "UNAUTHORIZED", message: "Send a valid token: Authorization: Bearer <token>." } }), {
    status: 401,
    headers: { "content-type": "application/json; charset=utf-8", "www-authenticate": 'Bearer realm="twiggy"', "cache-control": "no-store" },
  });
}

export async function readJson(request: Request): Promise<unknown> {
  const text = await request.text();
  if (!text.trim()) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new CommerceError("INVALID_JSON", "The request body is not valid JSON.", 400);
  }
}

/** Authenticates the caller, runs the handler with their profile, and maps errors to JSON. */
export async function withUser(request: Request, handler: (profile: Profile) => Promise<unknown>): Promise<Response> {
  try {
    const profile = await authenticate(request);
    if (!profile) return unauthorized();
    const result = await handler(profile);
    return result instanceof Response ? result : json(result);
  } catch (error) {
    return errorResponse(error);
  }
}

const flag = z.preprocess((v) => (v === "true" || v === "1" ? true : v === "false" || v === "0" ? false : v), z.boolean().optional());
const num = z.preprocess((v) => (typeof v === "string" && v.trim() !== "" ? Number(v) : v), z.number().finite().optional());

export const dishFilterSchema = {
  query: z.string().trim().max(80).optional(),
  veg_only: flag,
  max_price: num,
  min_rating: num,
  min_spice: num,
  max_spice: num,
  max_eta_minutes: num,
  exclude_allergens: z.preprocess((v) => (typeof v === "string" ? v.split(",").filter(Boolean) : v), z.array(z.string().max(40)).max(10).optional()),
};

export const searchQuerySchema = z.object({
  ...dishFilterSchema,
  city: z.string().trim().max(40).optional(),
  cuisine: z.string().trim().max(40).optional(),
  include_closed: flag,
  limit: num,
});

export const menuQuerySchema = z.object({ ...dishFilterSchema, include_ineligible: flag });

export function queryObject(request: Request): Record<string, string> {
  const out: Record<string, string> = {};
  // Accept spicy=... style aliases the README documents: price -> max_price, eta -> max_eta_minutes, veg -> veg_only.
  const aliases: Record<string, string> = { price: "max_price", eta: "max_eta_minutes", veg: "veg_only", rating: "min_rating", spice: "min_spice", q: "query" };
  new URL(request.url).searchParams.forEach((value, key) => {
    out[aliases[key] ?? key] = value;
  });
  return out;
}
