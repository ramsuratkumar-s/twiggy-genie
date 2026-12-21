import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { DIETS } from "@/lib/twiggy/rules";

const patchSchema = z.object({
  display_name: z.string().trim().max(80).optional(),
  diet: z.enum(DIETS).optional(),
  allergens: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  city: z.string().trim().min(1).max(40).optional(),
  budget: z.number().int().positive().max(1_000_000).nullable().optional(),
  address: z.string().trim().max(300).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});

export const Route = createFileRoute("/api/profile")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { withUser } = await import("@/lib/twiggy/http.server");
        const { getUsuals } = await import("@/lib/twiggy/commerce.server");
        return withUser(request, async (profile) => ({ profile, usuals: await getUsuals(profile) }));
      },
      PATCH: async ({ request }) => {
        const { withUser, readJson } = await import("@/lib/twiggy/http.server");
        const { updateProfile } = await import("@/lib/twiggy/commerce.server");
        return withUser(request, async (profile) => ({
          profile: await updateProfile(profile, patchSchema.parse(await readJson(request))),
        }));
      },
    },
  },
});
