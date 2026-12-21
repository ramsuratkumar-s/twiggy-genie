import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/orders/$id/cancel")({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const { withUser } = await import("@/lib/twiggy/http.server");
        const { cancelOrder } = await import("@/lib/twiggy/commerce.server");
        return withUser(request, async (profile) => ({ order: await cancelOrder(profile, params.id) }));
      },
    },
  },
});
