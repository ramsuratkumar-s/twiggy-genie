import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Clock, Loader2, Minus, Plus, ShoppingBag, Sparkles, Trash2, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useCart, useCartChange } from "@/hooks/use-twiggy";
import { ApiError, api } from "@/lib/twiggy/api";
import type { CartView, OrderPreview, OrderView, Usual } from "@/lib/twiggy/types";
import { DietMark, rupees } from "./bits";
import { useLocale } from "./LanguageSelect";
import { OrderTracker } from "./OrderTracker";
import { localizeWarning } from "@/lib/twiggy/i18n";

interface Props {
  orders: OrderView[];
  usuals: Usual[];
  onAskGenie: (text: string) => void;
}

export function CartPanel({ orders, usuals, onAskGenie }: Props) {
  const { m } = useLocale();
  const queryClient = useQueryClient();
  const cart = useCart();
  const change = useCartChange();
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [needsSecond, setNeedsSecond] = useState(false);

  const clear = useMutation({
    mutationFn: () => api<{ cart: CartView }>("/api/cart", { method: "DELETE" }),
    onSuccess: (data) => queryClient.setQueryData(["cart"], data.cart),
    onError: (error) => toast.error(error.message),
  });
  const makePreview = useMutation({
    mutationFn: () => api<OrderPreview>("/api/orders/preview", { method: "POST", body: "{}" }),
    onSuccess: (data) => {
      setNeedsSecond(false);
      setPreview(data);
    },
    onError: (error) => toast.error(error.message),
  });
  const place = useMutation({
    mutationFn: (secondApproval: boolean) =>
      api<{ order: OrderView }>("/api/orders", {
        method: "POST",
        body: JSON.stringify({ confirmation_id: preview?.confirmation_id, ...(secondApproval ? { second_approval: true } : {}) }),
      }),
    onSuccess: (data) => {
      setPreview(null);
      toast.success(m.orderPlacedToast(data.order.order_id));
      void queryClient.invalidateQueries({ queryKey: ["cart"] });
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
      void queryClient.invalidateQueries({ queryKey: ["profile"] });
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === "SECOND_APPROVAL_REQUIRED") {
        setNeedsSecond(true);
        return;
      }
      toast.error(error.message);
      setPreview(null);
      void queryClient.invalidateQueries({ queryKey: ["cart"] });
    },
  });

  const data = cart.data;
  const recent = orders.slice(0, 2);

  return (
    <aside aria-label={m.yourCart} className="flex min-h-0 flex-col gap-3">
      {recent.map((o) => (
        <OrderTracker key={o.order_id} order={o} />
      ))}
      <section className="flex min-h-0 flex-col rounded-3xl border border-border bg-card shadow-card">
        <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-4 pt-4">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-xl font-semibold">
              <ShoppingBag className="size-4 shrink-0 text-primary" /> {m.yourCart}
            </h2>
            {data?.restaurant && <p className="truncate text-xs text-muted-foreground">{m.from(data.restaurant.name)}</p>}
          </div>
          {data && data.items.length > 0 && (
            <Button variant="ghost" size="sm" className="h-8 text-muted-foreground" onClick={() => clear.mutate()} disabled={clear.isPending}>
              {m.clear}
            </Button>
          )}
        </header>

        {cart.isLoading && <Loader2 className="mx-auto my-8 size-5 animate-spin text-muted-foreground" />}
        {data && data.items.length === 0 && (
          <div className="px-4 pb-5 pt-3">
            <p className="text-sm text-muted-foreground">{m.emptyCart}</p>
            {usuals.length > 0 && (
              <div className="mt-3">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">{m.usuals}</p>
                <ul className="mt-1.5 grid gap-1.5">
                  {usuals.slice(0, 3).map((u) => (
                    <li key={u.dish_id}>
                      <button
                        type="button"
                        onClick={() => change.mutate({ dishId: u.dish_id, quantity: 1, mode: "add" })}
                        className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl border border-border px-3 py-2 text-left text-sm hover:bg-accent/60"
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{u.name}</span>
                          <span className="block truncate text-xs text-muted-foreground">{u.restaurant_name}</span>
                        </span>
                        <Plus className="size-4 text-primary" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {data && data.items.length > 0 && (
          <>
            <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto px-4">
              {data.items.map((item) => (
                <li key={item.dish_id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-2.5">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <DietMark type={item.veg_type} />
                      <span className="truncate text-sm font-medium">{item.name}</span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {rupees(item.unit_price)} {m.each} · <span className="font-semibold text-foreground">{rupees(item.line_total)}</span>
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center rounded-full border border-border">
                    <button
                      type="button"
                      aria-label={item.quantity === 1 ? `Remove ${item.name}` : `One less ${item.name}`}
                      disabled={change.isPending}
                      onClick={() => change.mutate({ dishId: item.dish_id, quantity: item.quantity - 1, mode: "set" })}
                      className="flex size-8 items-center justify-center rounded-full text-primary hover:bg-accent disabled:opacity-50"
                    >
                      {item.quantity === 1 ? <Trash2 className="size-3.5" /> : <Minus className="size-3.5" />}
                    </button>
                    <span className="w-6 text-center text-sm font-semibold tabular-nums" aria-label={`Quantity ${item.quantity}`}>
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      aria-label={`One more ${item.name}`}
                      disabled={change.isPending}
                      onClick={() => change.mutate({ dishId: item.dish_id, quantity: item.quantity + 1, mode: "set" })}
                      className="flex size-8 items-center justify-center rounded-full text-primary hover:bg-accent disabled:opacity-50"
                    >
                      <Plus className="size-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            <div className="border-t border-border px-4 pb-4 pt-3">
              {data.warnings.map((w) => (
                <p key={w} className="mb-1.5 flex items-start gap-1.5 text-xs text-chili">
                  <TriangleAlert className="mt-px size-3.5 shrink-0" /> {localizeWarning(m, w)}
                </p>
              ))}
              <div className="flex items-baseline justify-between">
                <span className="text-sm text-muted-foreground">{m.total}</span>
                <span className="font-display text-2xl font-semibold">{rupees(data.total)}</span>
              </div>
              {data.eta_minutes !== null && (
                <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                  <Clock className="size-3" /> {m.arrivesIn(data.eta_minutes)}
                </p>
              )}
              <Button className="mt-3 h-11 w-full rounded-2xl bg-saffron font-semibold shadow-warm hover:opacity-95" onClick={() => makePreview.mutate()} disabled={makePreview.isPending}>
                {makePreview.isPending && <Loader2 className="size-4 animate-spin" />}
                {m.reviewOrder}
              </Button>
              <Button variant="ghost" className="mt-1 h-9 w-full rounded-2xl text-primary" onClick={() => onAskGenie(m.previewMyCart)}>
                <Sparkles className="size-3.5" /> {m.askCheck}
              </Button>
            </div>
          </>
        )}
      </section>

      <Dialog open={preview !== null} onOpenChange={(open) => !open && setPreview(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">{needsSecond ? m.approveMore : m.reviewTitle}</DialogTitle>
            <DialogDescription>
              {needsSecond
                ? m.secondAsk(rupees(preview?.total ?? 0))
                : m.reviewNote(preview?.restaurant.name ?? "", preview?.delivery_address ?? "")}
            </DialogDescription>
          </DialogHeader>
          {preview && (
            <div>
              <ul className="divide-y divide-border text-sm">
                {preview.items.map((i) => (
                  <li key={i.dish_id} className="flex justify-between gap-3 py-1.5">
                    <span className="min-w-0 truncate">
                      {i.quantity} × {i.name}
                    </span>
                    <span className="shrink-0 font-medium">{rupees(i.line_total)}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-2 flex items-baseline justify-between border-t border-border pt-2">
                <span className="text-sm text-muted-foreground">{m.totalAbout(preview.eta_minutes)}</span>
                <span className="font-display text-2xl font-semibold">{rupees(preview.total)}</span>
              </div>
              {preview.warnings.map((w) => (
                <p key={w} className="mt-1.5 flex items-start gap-1.5 text-xs text-chili">
                  <TriangleAlert className="mt-px size-3.5 shrink-0" /> {localizeWarning(m, w)}
                </p>
              ))}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPreview(null)}>
              {m.notNow}
            </Button>
            <Button className="bg-saffron font-semibold" disabled={place.isPending} onClick={() => place.mutate(needsSecond)}>
              {place.isPending && <Loader2 className="size-4 animate-spin" />}
              {needsSecond ? m.approveAmount(rupees(preview?.total ?? 0)) : m.placeOrder}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </aside>
  );
}
