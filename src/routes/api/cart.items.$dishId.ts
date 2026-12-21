import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const setSchema = z.object({
  quantity: z.number().int().min(0).max(50),
  max_total: z.number().positive().optional(),
  allow_over_budget: z.boolean().optional(),
});

export const Route = createFileRoute("/api/cart/items/$dishId")({
  server: {
    handlers: {
      PATCH: async ({ request, params }) => {
        const { withUser, readJson } = await import("@/lib/twiggy/http.server");
        const { mutateCart } = await import("@/lib/twiggy/commerce.server");
        return withUser(request, async (profile) => ({
          cart: await mutateCart(profile, { ...setSchema.parse(await readJson(request)), dish_id: params.dishId, mode: "set" }),
        }));
      },
      DELETE: async ({ request, params }) => {
        const { withUser } = await import("@/lib/twiggy/http.server");
        const { mutateCart } = await import("@/lib/twiggy/commerce.server");
        return withUser(request, async (profile) => ({
          cart: await mutateCart(profile, { dish_id: params.dishId, quantity: 0, mode: "set" }),
        }));
      },
    },
  },
});
