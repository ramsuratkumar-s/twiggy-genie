import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/cart/")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { withUser } = await import("@/lib/twiggy/http.server");
        const { getCart } = await import("@/lib/twiggy/commerce.server");
        return withUser(request, async (profile) => ({ cart: await getCart(profile) }));
      },
      DELETE: async ({ request }) => {
        const { withUser } = await import("@/lib/twiggy/http.server");
        const { clearCart } = await import("@/lib/twiggy/commerce.server");
        return withUser(request, async (profile) => ({ cart: await clearCart(profile) }));
      },
    },
  },
});
