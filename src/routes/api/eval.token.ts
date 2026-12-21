import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { DIETS } from "@/lib/twiggy/rules";

const bodySchema = z.object({
  diet: z.enum(DIETS).default("nonveg"),
  allergens: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  city: z.string().trim().min(1).max(40).default("Bengaluru"),
  budget: z.number().int().positive().max(1_000_000).nullable().optional(),
});

// POST /api/eval/token: every call creates a brand-new, isolated user with the given
// profile and returns a bearer token for the REST API and for /mcp. It grants access
// only to that new user's own (empty) data.
export const Route = createFileRoute("/api/eval/token")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { errorResponse, json, readJson } = await import("@/lib/twiggy/http.server");
        try {
          const input = bodySchema.parse(await readJson(request));
          const { createTokenUser } = await import("@/lib/twiggy/auth.server");
          const { token } = await createTokenUser(input);
          return json({ token });
        } catch (error) {
          return errorResponse(error);
        }
      },
    },
  },
});
