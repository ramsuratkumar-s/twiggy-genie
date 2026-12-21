import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { ApiError, api, apiFetch, readEventStream } from "@/lib/twiggy/api";
import type { CartView, MenuResult, OrderView, Profile, SearchResult, Usual } from "@/lib/twiggy/types";

export interface BrowseFilters {
  cuisine?: string | undefined;
  q?: string | undefined;
  veg?: boolean | undefined;
  spicy?: boolean | undefined;
  fast?: boolean | undefined;
  under?: number | undefined;
  top?: boolean | undefined;
}

export function useProfile() {
  return useQuery({ queryKey: ["profile"], queryFn: () => api<{ profile: Profile; usuals: Usual[] }>("/api/profile") });
}

export function useCart() {
  return useQuery({ queryKey: ["cart"], queryFn: () => api<{ cart: CartView }>("/api/cart").then((r) => r.cart) });
}

export function useOrders() {
  return useQuery({ queryKey: ["orders"], queryFn: () => api<{ orders: OrderView[] }>("/api/orders").then((r) => r.orders) });
}

export function useRestaurants(filters: BrowseFilters, profileStamp: string | undefined) {
  const params = new URLSearchParams({ limit: "20" });
  if (filters.cuisine) params.set("cuisine", filters.cuisine);
  if (filters.q) params.set("q", filters.q);
  if (filters.veg) params.set("veg", "true");
  if (filters.spicy) params.set("spice", "4");
  if (filters.fast) params.set("eta", "30");
  if (filters.under) params.set("price", String(filters.under));
  if (filters.top) params.set("rating", "4.3");
  const qs = params.toString();
  return useQuery({
    queryKey: ["restaurants", qs, profileStamp],
    queryFn: () => api<SearchResult>(`/api/restaurants?${qs}`),
    enabled: profileStamp !== undefined,
    placeholderData: (previous) => previous,
  });
}

export function useMenu(restaurantId: string | null, profileStamp: string | undefined) {
  return useQuery({
    queryKey: ["menu", restaurantId, profileStamp],
    queryFn: () => api<MenuResult>(`/api/restaurants/${restaurantId}/menu?include_ineligible=true`),
    enabled: restaurantId !== null,
  });
}

interface CartChange {
  dishId: string;
  quantity: number;
  mode: "add" | "set";
  replaceCart?: boolean;
}

export function useCartChange() {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: ({ dishId, quantity, mode, replaceCart }: CartChange) =>
      mode === "add"
        ? api<{ cart: CartView }>("/api/cart/items", {
            method: "POST",
            body: JSON.stringify({ dish_id: dishId, quantity, ...(replaceCart ? { replace_cart: true } : {}) }),
          })
        : api<{ cart: CartView }>(`/api/cart/items/${dishId}`, { method: "PATCH", body: JSON.stringify({ quantity }) }),
    onSuccess: (data) => queryClient.setQueryData(["cart"], data.cart),
    onError: (error, variables) => {
      if (error instanceof ApiError && error.code === "CART_RESTAURANT_MISMATCH") {
        toast.error("Your cart is from another restaurant", {
          description: "One order comes from one restaurant.",
          action: { label: "Start a new cart", onClick: () => mutation.mutate({ ...variables, replaceCart: true }) },
        });
        return;
      }
      toast.error(error.message);
    },
  });
  return mutation;
}

/** Follows one order over Server-Sent Events and keeps the orders cache current. */
export function useOrderStream(orderId: string | null, onStatus: (order: OrderView) => void) {
  const queryClient = useQueryClient();
  const handler = useRef(onStatus);
  handler.current = onStatus;
  useEffect(() => {
    if (!orderId) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await apiFetch(`/api/orders/${orderId}/events`, { signal: controller.signal });
        if (!response.ok) return;
        await readEventStream(
          response,
          (data) => {
            const order = (data as { order?: OrderView }).order;
            if (!order) return;
            queryClient.setQueryData<OrderView[]>(["orders"], (old) => (old ?? []).map((o) => (o.order_id === order.order_id ? order : o)));
            handler.current(order);
          },
          controller.signal,
        );
      } catch {
        // stream closed; the next orders refetch shows the current status
      } finally {
        if (!controller.signal.aborted) void queryClient.invalidateQueries({ queryKey: ["orders"] });
      }
    })();
    return () => controller.abort();
  }, [orderId, queryClient]);
}
