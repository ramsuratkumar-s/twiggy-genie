import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Bike, Check, ChefHat, CircleCheck, PackageCheck, Receipt } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/twiggy/api";
import type { OrderView } from "@/lib/twiggy/types";
import { cn } from "@/lib/utils";
import { rupees } from "./bits";
import { useLocale } from "./LanguageSelect";

const ICONS = [Receipt, Check, ChefHat, Bike, PackageCheck];

export function OrderTracker({ order }: { order: OrderView }) {
  const { locale, m } = useLocale();
  const queryClient = useQueryClient();
  const cancel = useMutation({
    mutationFn: () => api<{ order: OrderView }>(`/api/orders/${order.order_id}/cancel`, { method: "POST" }),
    onSuccess: () => {
      toast.success(m.orderCancelledToast(order.order_id));
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
      void queryClient.invalidateQueries({ queryKey: ["profile"] });
    },
    onError: (error) => toast.error(error.message),
  });
  const cancelled = order.status === "CANCELLED";
  return (
    <section aria-label={`Order ${order.order_id}`} className="rounded-3xl bg-ink p-4 text-ink-foreground shadow-card">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0">
          <p className="text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-primary-glow">{order.order_id}</p>
          <h3 className="truncate text-lg font-semibold" aria-live="polite">
            {m.status[order.status]}
          </h3>
          <p className="truncate text-xs text-ink-foreground/70">
            {order.restaurant.name} · {rupees(order.total)}
            {!cancelled && order.status !== "DELIVERED" ? ` · ${m.aboutMin(order.minutes_remaining)}` : ""}
          </p>
        </div>
        {order.status === "DELIVERED" && <CircleCheck className="size-6 text-primary-glow" />}
      </div>
      {!cancelled && (
        <ol className="mt-3 grid grid-cols-5 gap-1">
          {order.timeline.map((step, i) => {
            const Icon = ICONS[i] ?? Check;
            return (
              <li key={step.status} className="flex min-w-0 flex-col items-center gap-1 text-center">
                <span className={cn("h-1 w-full rounded-full", step.reached ? "bg-primary-glow" : "bg-ink-foreground/15")} />
                <Icon className={cn("size-4", step.reached ? "text-primary-glow" : "text-ink-foreground/35")} />
                <span className={cn("max-w-full text-[0.6rem] leading-tight wrap-anywhere", locale === "ta" && "sr-only", step.reached ? "text-ink-foreground" : "text-ink-foreground/45")}>
                  {locale === "en" ? step.status.replace(/_/g, " ").toLowerCase() : m.status[step.status]}
                </span>
              </li>
            );
          })}
        </ol>
      )}
      {order.cancellable && (
        <Button variant="ghost" size="sm" disabled={cancel.isPending} onClick={() => cancel.mutate()} className="mt-2 h-8 w-full rounded-full text-ink-foreground/80 hover:bg-ink-foreground/10 hover:text-ink-foreground">
          {m.cancelOrder}
        </Button>
      )}
    </section>
  );
}
