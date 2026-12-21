import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const placeSchema = z.object({
  confirmation_id: z.string().min(1).max(200),
  second_approval: z.boolean().optional(),
});

export const Route = createFileRoute("/api/orders/")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { withUser } = await import("@/lib/twiggy/http.server");
        const { listOrders } = await import("@/lib/twiggy/commerce.server");
        return withUser(request, async (profile) => ({ orders: await listOrders(profile) }));
      },
      // Place an order: needs the confirmation_id from POST /api/orders/preview.
      POST: async ({ request }) => {
        const { withUser, readJson, json } = await import("@/lib/twiggy/http.server");
        const { placeOrder } = await import("@/lib/twiggy/commerce.server");
        return withUser(request, async (profile) => json({ order: await placeOrder(profile, placeSchema.parse(await readJson(request))) }, 201));
      },
    },
  },
});
