import { createFileRoute } from "@tanstack/react-router";

// Server-Sent Events: pushes the order every time its status changes, then closes
// once it is DELIVERED or CANCELLED. Send the bearer in the Authorization header.
export const Route = createFileRoute("/api/orders/$id/events")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const { withUser } = await import("@/lib/twiggy/http.server");
        const { getOrderRow, orderView } = await import("@/lib/twiggy/commerce.server");
        return withUser(request, async (profile) => {
          let row = await getOrderRow(profile.user_id, params.id);
          const encoder = new TextEncoder();
          let timer: ReturnType<typeof setInterval> | undefined;
          const stream = new ReadableStream<Uint8Array>({
            start(controller) {
              let last = "";
              let ticks = 0;
              let busy = false;
              const close = () => {
                if (timer) clearInterval(timer);
                timer = undefined;
                try {
                  controller.close();
                } catch {
                  // already closed by the client
                }
              };
              const tick = async () => {
                if (busy) return;
                busy = true;
                try {
                  ticks += 1;
                  // Re-read the row every few seconds so a cancellation is noticed.
                  if (ticks % 4 === 0) row = await getOrderRow(profile.user_id, params.id);
                  const view = orderView(row, Date.now());
                  if (view.status !== last) {
                    last = view.status;
                    controller.enqueue(encoder.encode(`event: status\ndata: ${JSON.stringify({ order: view })}\n\n`));
                  } else if (ticks % 15 === 0) {
                    controller.enqueue(encoder.encode(": keep-alive\n\n"));
                  }
                  if (view.status === "DELIVERED" || view.status === "CANCELLED" || ticks > 300) close();
                } catch {
                  close();
                } finally {
                  busy = false;
                }
              };
              void tick();
              timer = setInterval(() => void tick(), 1000);
              request.signal.addEventListener("abort", close);
            },
            cancel() {
              if (timer) clearInterval(timer);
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
