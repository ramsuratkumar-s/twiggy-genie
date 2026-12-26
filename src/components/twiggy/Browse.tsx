import { getRouteApi } from "@tanstack/react-router";
import { Bike, Clock, Loader2, Plus, Search, Star, TriangleAlert, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useCartChange, useMenu, useRestaurants, type BrowseFilters } from "@/hooks/use-twiggy";
import { CUISINES } from "@/lib/twiggy/rules";
import type { DishView, Profile } from "@/lib/twiggy/types";
import { cn } from "@/lib/utils";
import { CUISINE_IMAGES, DietMark, Spice, rupees } from "./bits";
import { useLocale } from "./LanguageSelect";
import { CravingHero } from "./CravingHero";

const route = getRouteApi("/");

function DishRow({ dish, onAdd, adding }: { dish: DishView; onAdd: () => void; adding: boolean }) {
  return (
    <li className={cn("grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2.5", !dish.eligible && "opacity-55")}>
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <DietMark type={dish.veg_type} />
          <span className="truncate text-sm font-medium">{dish.name}</span>
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-muted-foreground">
          <span className="font-semibold text-foreground">{rupees(dish.price)}</span>
          <Spice level={dish.spice_level} />
          <span>{dish.eta_minutes} min</span>
          {dish.allergens.length > 0 && <span>has {dish.allergens.map((a) => a.replace("_", " ")).join(", ")}</span>}
        </div>
        {!dish.eligible && <p className="mt-0.5 text-xs text-chili">{dish.conflicts.join(" ")}</p>}
      </div>
      {dish.eligible && (
        <Button size="sm" variant="outline" className="h-8 shrink-0 rounded-full border-primary/40 px-3 text-primary hover:bg-accent" onClick={onAdd} disabled={adding} aria-label={`Add ${dish.name}`}>
          <Plus className="size-3.5" />
          Add
        </Button>
      )}
    </li>
  );
}

function MenuSheet({ restaurantId, stamp, onClose }: { restaurantId: string | null; stamp: string; onClose: () => void }) {
  const menu = useMenu(restaurantId, stamp);
  const change = useCartChange();
  const r = menu.data?.restaurant;
  return (
    <Sheet open={restaurantId !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full gap-0 overflow-y-auto p-0 sm:max-w-md">
        {r && <img src={CUISINE_IMAGES[r.cuisine]} alt="" width={900} height={600} className="h-40 w-full object-cover" />}
        <SheetHeader className="px-5 pb-2 pt-4">
          <SheetTitle className="font-display text-2xl">{r?.name ?? "Menu"}</SheetTitle>
          <SheetDescription>
            {r ? `${r.cuisine} · ${r.rating.toFixed(1)} ★ · ${r.distance_km} km away${r.is_open ? "" : " · Closed right now"}` : "Loading the menu…"}
          </SheetDescription>
        </SheetHeader>
        <div className="px-5 pb-8">
          {menu.isLoading && <Loader2 className="mx-auto mt-8 size-5 animate-spin text-muted-foreground" />}
          {r && !r.is_open && (
            <p className="mb-2 flex items-center gap-2 rounded-xl bg-chili/10 px-3 py-2 text-sm text-chili">
              <TriangleAlert className="size-4 shrink-0" /> This restaurant is closed and is not taking orders.
            </p>
          )}
          <ul className="divide-y divide-border">
            {menu.data?.dishes.map((d) => (
              <DishRow
                key={d.id}
                dish={r?.is_open ? d : { ...d, eligible: false, conflicts: d.conflicts.length ? d.conflicts : ["Restaurant is closed."] }}
                adding={change.isPending}
                onAdd={() => change.mutate({ dishId: d.id, quantity: 1, mode: "add" })}
              />
            ))}
          </ul>
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function Browse({ profile, onAskGenie }: { profile: Profile; onAskGenie: (text: string) => void }) {
  const { m } = useLocale();
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const filters: BrowseFilters = search;
  const stamp = profile.updated_at;
  const results = useRestaurants(filters, stamp);
  const change = useCartChange();
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [text, setText] = useState(search.q ?? "");

  useEffect(() => {
    const handle = setTimeout(() => {
      const q = text.trim();
      if (q !== (search.q ?? "")) void navigate({ to: ".", search: (prev) => ({ ...prev, q: q || undefined }), replace: true });
    }, 350);
    return () => clearTimeout(handle);
  }, [text, search.q, navigate]);

  const toggle = (key: "veg" | "spicy" | "fast" | "top") =>
    void navigate({ to: ".", search: (prev) => ({ ...prev, [key]: prev[key] ? undefined : true }), replace: true });
  const chips: { key: "veg" | "spicy" | "fast" | "top"; label: string }[] = [
    { key: "veg", label: m.pureVeg },
    { key: "spicy", label: m.spicy },
    { key: "fast", label: m.under30 },
    { key: "top", label: m.rated },
  ];

  return (
    <section aria-label="Browse restaurants" className="min-w-0">
      <CravingHero onPick={onAskGenie} />
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">{m.deliveringIn(profile.city)}</p>
          <h2 className="mt-1 text-3xl font-semibold leading-none sm:text-4xl">{m.whatSounds}</h2>
        </div>
      </div>

      <div className="scrollbar-none -mx-4 mt-4 flex gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
        {CUISINES.map((c, i) => {
          const active = search.cuisine === c;
          return (
            <button
              key={c}
              type="button"
              aria-pressed={active}
              onClick={() => void navigate({ to: ".", search: (prev) => ({ ...prev, cuisine: active ? undefined : c }), replace: true })}
              className={cn(
                "group relative h-24 w-28 shrink-0 overflow-hidden rounded-2xl text-left outline-hidden ring-offset-2 ring-offset-background transition focus-visible:ring-2 focus-visible:ring-ring sm:h-28 sm:w-36",
                active && "ring-2 ring-primary",
              )}
            >
              <img src={CUISINE_IMAGES[c]} alt="" width={900} height={600} loading={i < 4 ? "eager" : "lazy"} className="absolute inset-0 size-full object-cover transition duration-300 group-hover:scale-105" />
              <span className="absolute inset-0 bg-linear-to-t from-ink/85 via-ink/20 to-transparent" />
              <span className="absolute inset-x-2.5 bottom-2 font-display text-[0.95rem] font-semibold leading-tight text-ink-foreground">{c}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[12rem] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={m.searchPlaceholder} aria-label={m.searchPlaceholder} className="h-10 rounded-full bg-card pl-9 pr-9" />
          {text && (
            <button type="button" aria-label="Clear search" onClick={() => setText("")} className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground hover:bg-muted">
              <X className="size-3.5" />
            </button>
          )}
        </div>
        {chips.map((chip) => (
          <button
            key={chip.key}
            type="button"
            aria-pressed={Boolean(search[chip.key])}
            onClick={() => toggle(chip.key)}
            className={cn(
              "h-9 rounded-full border px-3.5 text-sm font-medium transition",
              search[chip.key] ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:bg-accent",
            )}
          >
            {chip.label}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={search.under === 300}
          onClick={() => void navigate({ to: ".", search: (prev) => ({ ...prev, under: prev.under ? undefined : 300 }), replace: true })}
          className={cn(
            "h-9 rounded-full border px-3.5 text-sm font-medium transition",
            search.under ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:bg-accent",
          )}
        >
          {m.under300}
        </button>
      </div>

      <div className="mt-5">
        {results.isLoading && (
          <div className="grid gap-4 sm:grid-cols-2">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-72 animate-pulse rounded-3xl bg-muted" />
            ))}
          </div>
        )}
        {results.isError && <p className="rounded-2xl bg-chili/10 p-4 text-sm text-chili">{results.error.message}</p>}
        {results.data && results.data.restaurants.length === 0 && (
          <div className="rounded-3xl border border-dashed border-border bg-card/60 p-8 text-center">
            <h2 className="text-xl font-semibold">Nothing matches that in {results.data.city}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {results.data.hidden_by_profile_count > 0
                ? `${results.data.hidden_by_profile_count} matching dishes were left out because they do not fit your diet or allergies.`
                : "Try removing a filter or a different search."}
            </p>
          </div>
        )}
        <div className={cn("grid gap-4 sm:grid-cols-2", results.isPlaceholderData && "opacity-60")}>
          {results.data?.restaurants.map((r) => (
            <article key={r.id} className="flex flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-card">
              <button type="button" onClick={() => setMenuFor(r.id)} className="group relative block h-32 w-full overflow-hidden text-left" aria-label={`Open menu of ${r.name}`}>
                <img src={CUISINE_IMAGES[r.cuisine]} alt="" width={900} height={600} loading="lazy" className="size-full object-cover transition duration-300 group-hover:scale-105" />
                <span className="absolute inset-0 bg-linear-to-t from-ink/80 to-transparent" />
                <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-card/95 px-2 py-0.5 text-xs font-semibold">
                  <Star className="size-3 fill-primary text-primary" />
                  {r.rating.toFixed(1)}
                </span>
                <span className="absolute inset-x-3 bottom-2.5">
                  <span className="block truncate font-display text-xl font-semibold text-ink-foreground">{r.name}</span>
                  <span className="flex items-center gap-2.5 text-xs text-ink-foreground/85">
                    <span>{r.cuisine}</span>
                    <span>{"₹".repeat(r.price_band)}</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="size-3" />
                      from {r.eta_minutes} min
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Bike className="size-3" />
                      {r.distance_km} km
                    </span>
                  </span>
                </span>
              </button>
              <ul className="flex-1 divide-y divide-border px-4">
                {r.top_dishes.slice(0, 3).map((d) => (
                  <DishRow key={d.id} dish={d} adding={change.isPending} onAdd={() => change.mutate({ dishId: d.id, quantity: 1, mode: "add" })} />
                ))}
              </ul>
              <button type="button" onClick={() => setMenuFor(r.id)} className="border-t border-border px-4 py-2.5 text-left text-sm font-semibold text-primary hover:bg-accent/60">
                See full menu{r.matching_dish_count > 3 ? ` · ${r.matching_dish_count} dishes match` : ""}
              </button>
            </article>
          ))}
        </div>
      </div>
      <MenuSheet restaurantId={menuFor} stamp={stamp} onClose={() => setMenuFor(null)} />
    </section>
  );
}
