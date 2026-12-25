import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { LOCALES } from "@/lib/twiggy/i18n";

const bodySchema = z.object({ message: z.string().trim().min(1).max(1000), locale: z.enum(LOCALES).default("en") });

// Genie chat. POST streams the reply as Server-Sent Events (text deltas, tool calls,
// tool results, then a final "done" with usage). GET returns the stored conversation.
export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { withUser } = await import("@/lib/twiggy/http.server");
        const { loadHistory } = await import("@/lib/genie/agent.server");
        return withUser(request, async (profile) => ({ turns: await loadHistory(profile.user_id, 20) }));
      },
      DELETE: async ({ request }) => {
        const { withUser } = await import("@/lib/twiggy/http.server");
        const { clearHistory } = await import("@/lib/genie/agent.server");
        return withUser(request, async (profile) => {
          await clearHistory(profile.user_id);
          return { ok: true };
        });
      },
      POST: async ({ request }) => {
        const { withUser, readJson } = await import("@/lib/twiggy/http.server");
        const { runGenieTurn } = await import("@/lib/genie/agent.server");
        return withUser(request, async (profile) => {
          const { message, locale } = bodySchema.parse(await readJson(request));
          const encoder = new TextEncoder();
          const stream = new ReadableStream<Uint8Array>({
            async start(controller) {
              const send = (event: unknown) => {
                try {
                  controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
                } catch {
                  // the client went away; the turn still finishes and is saved
                }
              };
              await runGenieTurn(profile, message, send, locale);
              try {
                controller.close();
              } catch {
                // already closed
              }
            },
          });
          return new Response(stream, {
            headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" },
          });
        });
      },
    },
  },
});
