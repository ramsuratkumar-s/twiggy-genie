import { Loader2, Sparkles, UserRound } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import hero from "@/assets/hero.jpg";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useSession } from "@/hooks/use-session";
import { supabase } from "@/integrations/supabase/client";
import { CITIES, DIETS, KNOWN_ALLERGENS } from "@/lib/twiggy/rules";
import { ALLERGEN_LABELS, DIET_LABELS } from "./bits";

export function Welcome() {
  const { startGuest } = useSession();
  const [city, setCity] = useState<string>("Bengaluru");
  const [diet, setDiet] = useState<string>("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [sent, setSent] = useState(false);

  async function begin() {
    setBusy(true);
    try {
      await startGuest({ diet, allergens, city, budget: null });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not start. Please try again.");
      setBusy(false);
    }
  }

  async function signIn() {
    setAuthBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setAuthBusy(false);
    if (error) toast.error(error.message);
  }

  async function signUp() {
    setAuthBusy(true);
    const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin } });
    setAuthBusy(false);
    if (error) toast.error(error.message);
    else if (!data.session) setSent(true);
  }

  return (
    <main className="min-h-dvh bg-background">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-6 sm:px-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:items-center lg:gap-12 lg:py-12">
        <section>
          <div className="flex items-center gap-2 text-sm font-semibold text-primary">
            <span className="flex size-8 items-center justify-center rounded-xl bg-saffron text-primary-foreground">
              <Sparkles className="size-4" />
            </span>
            Twiggy Genie
          </div>
          <h1 className="mt-5 text-5xl font-semibold leading-[0.95] text-foreground sm:text-6xl lg:text-7xl">
            Say what you’re <em className="text-primary">craving.</em>
          </h1>
          <p className="mt-4 max-w-md text-base text-muted-foreground sm:text-lg">
            Genie finds it, checks it against your diet and allergies, shows you the bill, and orders only when you say yes.
          </p>

          <div className="mt-7 rounded-3xl border border-border bg-card p-5 shadow-card sm:p-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid content-start gap-1.5">
                <Label htmlFor="welcome-city">Deliver in</Label>
                <Select value={city} onValueChange={setCity}>
                  <SelectTrigger id="welcome-city" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CITIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label>I eat</Label>
                <ToggleGroup type="single" value={diet} onValueChange={(v) => v && setDiet(v)} variant="outline" className="grid w-full grid-cols-2 gap-1.5">
                  {DIETS.map((d) => (
                    <ToggleGroupItem key={d} value={d} className="h-9 rounded-lg text-xs data-[state=on]:border-primary data-[state=on]:bg-accent">
                      {DIET_LABELS[d]}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>
            </div>
            <div className="mt-4 grid gap-1.5">
              <Label>Allergic to</Label>
              <ToggleGroup type="multiple" value={allergens} onValueChange={setAllergens} variant="outline" className="flex flex-wrap justify-start gap-1.5">
                {KNOWN_ALLERGENS.map((a) => (
                  <ToggleGroupItem key={a} value={a} className="h-8 rounded-full px-3 text-xs data-[state=on]:border-chili data-[state=on]:bg-chili/10 data-[state=on]:text-chili">
                    {ALLERGEN_LABELS[a]}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
            <Button onClick={begin} disabled={busy} size="lg" className="mt-5 h-12 w-full rounded-2xl bg-saffron text-base font-semibold shadow-warm hover:opacity-95">
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
              Start ordering
            </Button>
            <p className="mt-2 text-center text-xs text-muted-foreground">Starts a guest session on this device. Orders here are simulated: nothing is charged or delivered.</p>
          </div>

          <div className="mt-5 rounded-3xl border border-border bg-card/60 p-5">
            <h2 className="text-lg font-semibold">Have an account?</h2>
            <Button type="button" onClick={begin} disabled={busy} variant="outline" size="lg" className="mt-3 h-11 w-full rounded-2xl border-primary text-base font-semibold text-primary">
              {busy ? <Loader2 className="size-4 animate-spin" /> : <UserRound className="size-4" />}
              Continue as guest
            </Button>
            <p className="mt-1.5 text-center text-xs text-muted-foreground">No account needed. Uses the city, diet and allergies chosen above.</p>
            {sent ? (
              <p className="mt-2 text-sm text-muted-foreground">Check your inbox at {email} and open the confirmation link, then sign in here.</p>
            ) : (
              <Tabs defaultValue="in" className="mt-3">
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="in">Sign in</TabsTrigger>
                  <TabsTrigger value="up">Create account</TabsTrigger>
                </TabsList>
                {(["in", "up"] as const).map((mode) => (
                  <TabsContent key={mode} value={mode}>
                    <form
                      className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void (mode === "in" ? signIn() : signUp());
                      }}
                    >
                      <div className="grid gap-1.5">
                        <Label htmlFor={`email-${mode}`}>Email</Label>
                        <Input id={`email-${mode}`} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
                      </div>
                      <div className="grid gap-1.5">
                        <Label htmlFor={`password-${mode}`}>Password</Label>
                        <Input
                          id={`password-${mode}`}
                          type="password"
                          autoComplete={mode === "in" ? "current-password" : "new-password"}
                          required
                          minLength={8}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                        />
                      </div>
                      <Button type="submit" variant="secondary" disabled={authBusy}>
                        {authBusy && <Loader2 className="size-4 animate-spin" />}
                        {mode === "in" ? "Sign in" : "Create account"}
                      </Button>
                    </form>
                  </TabsContent>
                ))}
              </Tabs>
            )}
          </div>
        </section>

        <div className="relative hidden lg:block">
          <img src={hero} alt="An Indian feast: biryani, dosa, paneer tikka, naan and gulab jamun" width={1600} height={900} fetchPriority="high" className="aspect-[4/5] w-full rounded-[2.5rem] object-cover shadow-warm" />
          <div className="absolute -left-6 bottom-10 max-w-[15rem] rounded-2xl rounded-bl-sm bg-ink px-4 py-3 text-sm text-ink-foreground shadow-card">
            “Something spicy under ₹300, in 30 minutes.”
          </div>
          <div className="absolute -left-2 bottom-0 max-w-[16rem] translate-y-1/2 rounded-2xl rounded-tl-sm border border-border bg-card px-4 py-3 text-sm shadow-card">
            Mysore Masala Dosa, ₹272, 18 min. Shall I place it?
          </div>
        </div>
      </div>
    </main>
  );
}
