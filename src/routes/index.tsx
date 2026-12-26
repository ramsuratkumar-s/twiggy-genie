import { createFileRoute } from "@tanstack/react-router";
import { LogOut, MapPin, ShoppingBag, Sparkles, UserRound, UtensilsCrossed } from "lucide-react";
import { useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import { Browse } from "@/components/twiggy/Browse";
import { CartPanel } from "@/components/twiggy/CartPanel";
import { GeniePanel, type GenieNote } from "@/components/twiggy/GeniePanel";
import { LanguageSelect, useLocale } from "@/components/twiggy/LanguageSelect";
import { ProfileSheet } from "@/components/twiggy/ProfileSheet";
import { Welcome } from "@/components/twiggy/Welcome";
import { useSession } from "@/hooks/use-session";
import { useCart, useOrderStream, useOrders, useProfile } from "@/hooks/use-twiggy";
import { isSessionExpired } from "@/lib/twiggy/api";
import type { OrderView } from "@/lib/twiggy/types";
import { cn } from "@/lib/utils";

interface HomeSearch {
  cuisine?: string | undefined;
  q?: string | undefined;
  veg?: boolean | undefined;
  spicy?: boolean | undefined;
  fast?: boolean | undefined;
  top?: boolean | undefined;
  under?: number | undefined;
}

const truthy = (v: unknown) => v === true || v === "true";

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>): HomeSearch => {
    const under = Number(search["under"]);
    return {
      ...(typeof search["cuisine"] === "string" && search["cuisine"] ? { cuisine: search["cuisine"].slice(0, 40) } : {}),
      ...(typeof search["q"] === "string" && search["q"] ? { q: search["q"].slice(0, 80) } : {}),
      ...(truthy(search["veg"]) ? { veg: true } : {}),
      ...(truthy(search["spicy"]) ? { spicy: true } : {}),
      ...(truthy(search["fast"]) ? { fast: true } : {}),
      ...(truthy(search["top"]) ? { top: true } : {}),
      ...(Number.isFinite(under) && under > 0 ? { under: Math.min(under, 5000) } : {}),
    };
  },
  head: () => ({
    meta: [
      { title: "Twiggy Genie — order food by just asking" },
      { name: "description", content: "Tell Genie what you feel like. It checks your diet and allergies, shows the bill, and orders only when you say yes." },
      { property: "og:title", content: "Twiggy Genie — order food by just asking" },
      { property: "og:description", content: "Tell Genie what you feel like. It checks your diet and allergies, shows the bill, and orders only when you say yes." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  const { status } = useSession();
  if (status === "loading") {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background">
        <span className="flex size-12 animate-pulse items-center justify-center rounded-2xl bg-saffron text-primary-foreground">
          <Sparkles className="size-5" />
        </span>
      </div>
    );
  }
  if (status === "signed_out") return <Welcome />;
  return <OrderingApp />;
}

type Tab = "browse" | "genie" | "cart";

function OrderingApp() {
  const { status, email, signOut } = useSession();
  const { m } = useLocale();
  const profileQuery = useProfile();
  const cart = useCart();
  const orders = useOrders();
  const [tab, setTab] = useState<Tab>("browse");
  const [profileOpen, setProfileOpen] = useState(false);
  const [notes, setNotes] = useState<GenieNote[]>([]);
  const [outbox, setOutbox] = useState<{ id: number; text: string } | null>(null);

  const active = orders.data?.find((o) => o.status !== "DELIVERED" && o.status !== "CANCELLED") ?? null;
  const onStatus = useCallback((order: OrderView) => {
    setNotes((current) => {
      const id = `${order.order_id}:${order.status}`;
      if (current.some((n) => n.id === id)) return current;
      return [...current, { id, text: `${order.order_id}: ${m.status[order.status] ?? order.status}` }];
    });
  }, [m]);
  useOrderStream(active?.order_id ?? null, onStatus);

  const askGenie = useCallback((text: string) => {
    setTab("genie");
    setOutbox((current) => ({ id: (current?.id ?? 0) + 1, text }));
  }, []);

  const profile = profileQuery.data?.profile;
  const count = cart.data?.item_count ?? 0;

  const expired = isSessionExpired(profileQuery.error);
  if (expired || (profileQuery.isError && !profileQuery.data)) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-background px-6 text-center">
        <h1 className="text-2xl font-semibold">{expired ? "Your session has ended" : "We couldn’t load your account"}</h1>
        <p className="max-w-sm text-sm text-muted-foreground">
          {expired ? "Please start again to keep ordering." : "You are still signed in. Check your connection and try again."}
        </p>
        <Button onClick={() => void profileQuery.refetch()} disabled={profileQuery.isFetching}>
          Try again
        </Button>
        <Button variant="ghost" className="text-muted-foreground" onClick={() => void signOut()}>
          {expired ? "Start again" : status === "guest" ? "End session" : "Sign out"}
        </Button>
      </div>
    );
  }

  const tabs: { id: Tab; label: string; icon: typeof Sparkles }[] = [
    { id: "browse", label: m.browse, icon: UtensilsCrossed },
    { id: "genie", label: m.genie, icon: Sparkles },
    { id: "cart", label: m.cart, icon: ShoppingBag },
  ];

  return (
    <div className="min-h-dvh bg-background">
      <header className="sticky top-0 z-30 border-b border-border bg-background/90 backdrop-blur-md">
        <div className="mx-auto grid h-16 max-w-[1500px] grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="hidden size-9 shrink-0 items-center justify-center rounded-xl bg-saffron text-primary-foreground sm:flex">
              <Sparkles className="size-4" />
            </span>
            <div className="min-w-0">
              <p className="truncate font-display text-xl font-semibold leading-none">Twiggy Genie</p>
              {profile && (
                <p className="mt-0.5 flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                  <MapPin className="size-3 shrink-0 text-primary" />
                  <span className="truncate">{profile.address || profile.city}</span>
                </p>
              )}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <LanguageSelect />
            {profile && (
              <Button variant="outline" size="sm" className="h-9 rounded-full" onClick={() => setProfileOpen(true)} aria-label="Edit your profile">
                <UserRound className="size-4" />
                <span className="hidden sm:inline">{m.diet[profile.diet]}</span>
                {profile.allergens.length > 0 && <span className="hidden text-chili sm:inline">· {m.allergies(profile.allergens.length)}</span>}
              </Button>
            )}
            <Button variant="ghost" size="sm" className="h-9 rounded-full text-muted-foreground" onClick={() => void signOut()} aria-label={status === "guest" ? m.endSession : `${m.signOut} ${email ?? ""}`}>
              <LogOut className="size-4" />
              <span className="hidden md:inline">{status === "guest" ? m.endSession : m.signOut}</span>
            </Button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[1500px] gap-5 px-4 pb-24 pt-5 sm:px-6 lg:grid lg:grid-cols-[minmax(0,1fr)_390px] lg:pb-6 xl:grid-cols-[minmax(0,1fr)_390px_320px]">
        <div className={cn(tab !== "browse" && "hidden lg:block")}>{profile && <Browse profile={profile} onAskGenie={askGenie} />}</div>
        <div className="lg:sticky lg:top-[5.25rem] lg:flex lg:h-[calc(100dvh-6.5rem)] lg:flex-col lg:gap-4 xl:contents">
          <div className={cn("h-[min(34rem,calc(100dvh-10.5rem))] min-h-0 lg:h-auto lg:max-h-[34rem] lg:flex-1 xl:sticky xl:top-[5.25rem] xl:h-[min(34rem,calc(100dvh-6.5rem))] xl:flex-none xl:self-start", tab !== "genie" && "hidden lg:block")}>
            <GeniePanel notes={notes} outbox={outbox} hasCart={count > 0} hasUsuals={(profileQuery.data?.usuals.length ?? 0) > 0} />
          </div>
          <div className={cn("min-h-0 lg:max-h-[45%] lg:overflow-y-auto xl:sticky xl:top-[5.25rem] xl:max-h-[calc(100dvh-6.5rem)] xl:self-start", tab !== "cart" && "hidden lg:block")}>
            <CartPanel orders={orders.data ?? []} usuals={profileQuery.data?.usuals ?? []} onAskGenie={askGenie} />
          </div>
        </div>
      </div>

      <nav aria-label="Sections" className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 backdrop-blur-md lg:hidden">
        <div className="mx-auto grid max-w-md grid-cols-3">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-current={tab === id ? "page" : undefined}
              onClick={() => setTab(id)}
              className={cn("relative flex h-16 flex-col items-center justify-center gap-0.5 text-xs font-medium", tab === id ? "text-primary" : "text-muted-foreground")}
            >
              <span className="relative">
                <Icon className="size-5" />
                {id === "cart" && count > 0 && (
                  <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[0.6rem] font-bold text-primary-foreground">{count}</span>
                )}
              </span>
              {label}
            </button>
          ))}
        </div>
      </nav>
      {profile && <ProfileSheet profile={profile} open={profileOpen} onOpenChange={setProfileOpen} />}
    </div>
  );
}
