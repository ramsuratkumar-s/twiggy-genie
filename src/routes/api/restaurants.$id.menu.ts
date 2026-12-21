import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/restaurants/$id/menu")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const { withUser, menuQuerySchema, queryObject } = await import("@/lib/twiggy/http.server");
        const { getMenu } = await import("@/lib/twiggy/commerce.server");
        return withUser(request, (profile) => getMenu(profile, params.id, menuQuerySchema.parse(queryObject(request))));
      },
    },
  },
});
