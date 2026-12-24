// Browser-side client for the Twiggy REST API. The bearer is either the signed-in
// account's session token or a guest token created by POST /api/eval/token.
import { supabase } from "@/integrations/supabase/client";

const GUEST_KEY = "twiggy_guest_token";

export function getGuestToken(): string | null {
  try {
    return window.localStorage.getItem(GUEST_KEY);
  } catch {
    return null;
  }
}

export function setGuestToken(token: string | null): void {
  try {
    if (token) window.localStorage.setItem(GUEST_KEY, token);
    else window.localStorage.removeItem(GUEST_KEY);
  } catch {
    // storage unavailable: the session simply will not survive a reload
  }
}

export async function getBearer(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? getGuestToken();
}

export class ApiError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
  ) {
    super(message);
  }
}

/**
 * Only a rejected sign-in (401) ends a session. A network or server failure keeps the
 * guest token or account session, so a passing hiccup never forces a new sign-in.
 */
export function isSessionExpired(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const token = await getBearer();
  const headers = new Headers(init.headers);
  if (token) headers.set("authorization", `Bearer ${token}`);
  if (init.body) headers.set("content-type", "application/json");
  return fetch(path, { ...init, headers });
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await apiFetch(path, init);
  const body = (await response.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
  if (!response.ok) {
    throw new ApiError(body?.error?.code ?? "REQUEST_FAILED", body?.error?.message ?? "That did not work. Please try again.", response.status);
  }
  return body as T;
}

/** Reads a text/event-stream response and calls onEvent for each "data:" payload. */
export async function readEventStream(response: Response, onEvent: (data: unknown) => void, signal?: AbortSignal): Promise<void> {
  const reader = response.body?.getReader();
  if (!reader) return;
  const decoder = new TextDecoder();
  let buffer = "";
  while (!signal?.aborted) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let index = buffer.indexOf("\n\n");
    while (index !== -1) {
      const block = buffer.slice(0, index);
      buffer = buffer.slice(index + 2);
      for (const line of block.split("\n")) {
        if (line.startsWith("data:")) {
          try {
            onEvent(JSON.parse(line.slice(5)));
          } catch {
            // ignore a malformed frame
          }
        }
      }
      index = buffer.indexOf("\n\n");
    }
  }
}
