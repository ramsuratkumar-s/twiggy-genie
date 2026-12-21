import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const addSchema = z.object({
  dish_id: z.string().trim().min(1).max(20),
  quantity: z.number().int().min(1).max(50).default(1),
  replace_cart: z.boolean().optional(),
  max_total: z.number().positive().optional(),
  allow_over_budget: z.boolean().optional(),
});

export const Route = createFileRoute("/api/cart/items/")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { withUser, readJson } = await import("@/lib/twiggy/http.server");
        const { mutateCart } = await import("@/lib/twiggy/commerce.server");
        return withUser(request, async (profile) => ({
          cart: await mutateCart(profile, { ...addSchema.parse(await readJson(request)), mode: "add" }),
        }));
      },
    },
  },
});
