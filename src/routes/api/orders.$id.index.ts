import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/orders/$id/")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const { withUser } = await import("@/lib/twiggy/http.server");
        const { getOrder } = await import("@/lib/twiggy/commerce.server");
        return withUser(request, async (profile) => ({ order: await getOrder(profile, params.id) }));
      },
    },
  },
});
