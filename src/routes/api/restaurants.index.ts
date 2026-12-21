import { createFileRoute } from "@tanstack/react-router";

// GET /api/restaurants?city=&cuisine=&veg=&price=&rating=&spice=&eta=&q=
export const Route = createFileRoute("/api/restaurants/")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { withUser, searchQuerySchema, queryObject } = await import("@/lib/twiggy/http.server");
        const { searchRestaurants } = await import("@/lib/twiggy/commerce.server");
        return withUser(request, (profile) => searchRestaurants(profile, searchQuerySchema.parse(queryObject(request))));
      },
    },
  },
});
