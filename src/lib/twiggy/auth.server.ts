// Resolves "Authorization: Bearer ..." to a user. Two kinds of bearer are accepted on
// the REST API and on /mcp alike:
//   - tg_... access tokens minted by POST /api/eval/token (stored only as SHA-256 hashes)
//   - sign-in session tokens of app accounts (verified against the auth service)
import { createClient, isAuthRetryableFetchError } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { CommerceError, createProfile, randomToken, rowToProfile, sha256Hex, type ProfileInput } from "./commerce.server";
import type { Profile } from "./types";

const TOKEN_PREFIX = "tg_";

export async function createTokenUser(input: ProfileInput): Promise<{ token: string; profile: Profile }> {
  const userId = crypto.randomUUID();
  const profile = await createProfile(userId, "eval", input);
  const token = `${TOKEN_PREFIX}${randomToken(32)}`;
  const { error } = await supabaseAdmin.from("api_tokens").insert({ token_hash: await sha256Hex(token), user_id: userId });
  if (error) {
    console.error(`[auth] token insert: ${error.message}`);
    throw new CommerceError("INTERNAL", "Could not create a token. Please try again.", 500);
  }
  return { token, profile };
}

export function bearerFrom(request: Request): string | null {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match?.[1] ?? null;
}

async function verifySessionToken(token: string): Promise<string | null> {
  if (token.split(".").length !== 3) return null;
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) return null;
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await client.auth.getClaims(token);
  // The auth service being unreachable says nothing about the token: fail, don't reject it.
  if (isAuthRetryableFetchError(error)) throw unavailable("session check", error.message);
  const sub = data?.claims?.sub;
  if (error || typeof sub !== "string" || data?.claims?.["role"] !== "authenticated") return null;
  return sub;
}

/** A lookup that failed is a server error (500), never an expired session (401). */
function unavailable(what: string, message: string): CommerceError {
  console.error(`[auth] ${what}: ${message}`);
  return new CommerceError("INTERNAL", "Something went wrong on our side. Please try again.", 500);
}

/** Returns the caller's profile, or null when the bearer is missing, unknown or expired. */
export async function authenticate(request: Request): Promise<Profile | null> {
  const token = bearerFrom(request);
  if (!token) return null;
  if (token.startsWith(TOKEN_PREFIX)) {
    const { data, error } = await supabaseAdmin
      .from("api_tokens")
      .select("expires_at, profile:profiles(*)")
      .eq("token_hash", await sha256Hex(token))
      .maybeSingle();
    if (error) throw unavailable("token lookup", error.message);
    if (!data || Date.parse(data.expires_at) <= Date.now() || !data.profile) return null;
    return rowToProfile(data.profile as unknown as Record<string, unknown>);
  }
  const userId = await verifySessionToken(token);
  if (!userId) return null;
  const { data, error } = await supabaseAdmin.from("profiles").select("*").eq("user_id", userId).maybeSingle();
  if (error) throw unavailable("profile lookup", error.message);
  return data ? rowToProfile(data) : createProfile(userId, "user", {});
}
