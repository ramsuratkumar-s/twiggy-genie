import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const previewSchema = z.object({ max_total: z.number().positive().optional() });

export const Route = createFileRoute("/api/orders/preview")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { withUser, readJson } = await import("@/lib/twiggy/http.server");
        const { previewOrder } = await import("@/lib/twiggy/commerce.server");
        return withUser(request, async (profile) => previewOrder(profile, previewSchema.parse(await readJson(request))));
      },
    },
  },
});
