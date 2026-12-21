import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, LocateFixed } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { api } from "@/lib/twiggy/api";
import { CITIES, DIETS, KNOWN_ALLERGENS } from "@/lib/twiggy/rules";
import type { Profile } from "@/lib/twiggy/types";
import { ALLERGEN_LABELS, DIET_LABELS } from "./bits";

interface Props {
  profile: Profile;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ProfileSheet({ profile, open, onOpenChange }: Props) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    display_name: profile.display_name,
    city: profile.city,
    diet: profile.diet as string,
    allergens: profile.allergens,
    budget: profile.budget === null ? "" : String(profile.budget),
    address: profile.address,
    lat: String(profile.lat),
    lng: String(profile.lng),
  });
  useEffect(() => {
    if (open) {
      setForm({
        display_name: profile.display_name,
        city: profile.city,
        diet: profile.diet,
        allergens: profile.allergens,
        budget: profile.budget === null ? "" : String(profile.budget),
        address: profile.address,
        lat: String(profile.lat),
        lng: String(profile.lng),
      });
    }
  }, [open, profile]);

  const save = useMutation({
    mutationFn: () => {
      const cityChanged = form.city !== profile.city;
      const coordsEdited = form.lat !== String(profile.lat) || form.lng !== String(profile.lng);
      return api<{ profile: Profile }>("/api/profile", {
        method: "PATCH",
        body: JSON.stringify({
          display_name: form.display_name,
          city: form.city,
          diet: form.diet,
          allergens: form.allergens,
          budget: form.budget.trim() === "" ? null : Math.round(Number(form.budget)),
          // Changing city without touching the coordinates moves you to that city's centre.
          ...(cityChanged && !coordsEdited ? {} : { address: form.address, lat: Number(form.lat), lng: Number(form.lng) }),
        }),
      });
    },
    onSuccess: () => {
      toast.success("Profile saved");
      void queryClient.invalidateQueries();
      onOpenChange(false);
    },
    onError: (error) => toast.error(error.message),
  });

  function locate() {
    if (!("geolocation" in navigator)) {
      toast.error("This browser cannot share your location.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => setForm((f) => ({ ...f, lat: pos.coords.latitude.toFixed(5), lng: pos.coords.longitude.toFixed(5) })),
      () => toast.error("Could not read your location. You can type the coordinates instead."),
    );
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle className="font-display text-2xl">Your profile</SheetTitle>
          <SheetDescription>Genie and the menu follow these rules on every order.</SheetDescription>
        </SheetHeader>
        <form
          id="profile-form"
          className="grid gap-4 px-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="p-name">Name</Label>
            <Input id="p-name" value={form.display_name} maxLength={80} onChange={(e) => setForm({ ...form, display_name: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="p-city">City</Label>
              <Select value={form.city} onValueChange={(city) => setForm({ ...form, city })}>
                <SelectTrigger id="p-city" className="w-full">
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
              <Label htmlFor="p-budget">Budget per order (₹)</Label>
              <Input id="p-budget" inputMode="numeric" placeholder="No limit" value={form.budget} onChange={(e) => setForm({ ...form, budget: e.target.value.replace(/[^\d]/g, "") })} />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label>Diet</Label>
            <ToggleGroup type="single" value={form.diet} onValueChange={(diet) => diet && setForm({ ...form, diet })} variant="outline" className="grid w-full grid-cols-2 gap-1.5">
              {DIETS.map((d) => (
                <ToggleGroupItem key={d} value={d} className="h-9 rounded-lg text-xs data-[state=on]:border-primary data-[state=on]:bg-accent">
                  {DIET_LABELS[d]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
          <div className="grid gap-1.5">
            <Label>Allergies</Label>
            <ToggleGroup type="multiple" value={form.allergens} onValueChange={(allergens) => setForm({ ...form, allergens })} variant="outline" className="flex flex-wrap justify-start gap-1.5">
              {KNOWN_ALLERGENS.map((a) => (
                <ToggleGroupItem key={a} value={a} className="h-8 rounded-full px-3 text-xs data-[state=on]:border-chili data-[state=on]:bg-chili/10 data-[state=on]:text-chili">
                  {ALLERGEN_LABELS[a]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="p-address">Delivery address</Label>
            <Input id="p-address" value={form.address} maxLength={300} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </div>
          <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="p-lat">Latitude</Label>
              <Input id="p-lat" inputMode="decimal" value={form.lat} onChange={(e) => setForm({ ...form, lat: e.target.value })} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="p-lng">Longitude</Label>
              <Input id="p-lng" inputMode="decimal" value={form.lng} onChange={(e) => setForm({ ...form, lng: e.target.value })} />
            </div>
            <Button type="button" variant="outline" size="icon" onClick={locate} aria-label="Use my current location">
              <LocateFixed className="size-4" />
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">Delivery time is the dish's prep time plus travel from the restaurant to these coordinates.</p>
        </form>
        <SheetFooter>
          <Button type="submit" form="profile-form" disabled={save.isPending} className="bg-saffron font-semibold">
            {save.isPending && <Loader2 className="size-4 animate-spin" />}
            Save profile
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
