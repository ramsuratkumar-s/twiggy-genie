import { describe, expect, it } from "vitest";

import { ApiError, isSessionExpired } from "@/lib/twiggy/api";

// A session ends only on explicit logout or genuine expiry, never on a passing failure.
describe("session expiry", () => {
  it("treats a rejected sign-in as expired", () => {
    expect(isSessionExpired(new ApiError("UNAUTHORIZED", "no", 401))).toBe(true);
  });

  it("keeps the session on server and network failures", () => {
    expect(isSessionExpired(new ApiError("INTERNAL", "down", 500))).toBe(false);
    expect(isSessionExpired(new TypeError("Failed to fetch"))).toBe(false);
    expect(isSessionExpired(null)).toBe(false);
  });
});
