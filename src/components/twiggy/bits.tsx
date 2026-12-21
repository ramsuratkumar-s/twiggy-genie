import { Flame } from "lucide-react";
import biryani from "@/assets/biryani.jpg";
import chinese from "@/assets/chinese.jpg";
import desserts from "@/assets/desserts.jpg";
import healthy from "@/assets/healthy.jpg";
import northIndian from "@/assets/north-indian.jpg";
import seafood from "@/assets/seafood.jpg";
import southIndian from "@/assets/south-indian.jpg";
import streetFood from "@/assets/street-food.jpg";
import { cn } from "@/lib/utils";

export const CUISINE_IMAGES: Record<string, string> = {
  "South Indian": southIndian,
  "North Indian": northIndian,
  Biryani: biryani,
  Chinese: chinese,
  "Street Food": streetFood,
  Healthy: healthy,
  Seafood: seafood,
  Desserts: desserts,
};

export const ALLERGEN_LABELS: Record<string, string> = {
  dairy: "Dairy",
  gluten: "Gluten",
  soy: "Soy",
  peanut: "Peanut",
  tree_nut: "Tree nuts",
  egg: "Egg",
  shellfish: "Shellfish",
};

export const DIET_LABELS: Record<string, string> = {
  veg: "Vegetarian",
  jain: "Jain",
  eggetarian: "Eggetarian",
  nonveg: "Non-veg",
};

export const STATUS_LABELS: Record<string, string> = {
  PLACED: "Order placed",
  ACCEPTED: "Restaurant accepted",
  PREPARING: "Being prepared",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

export const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/** The square-and-dot mark Indian menus use: green veg, amber egg, red non-veg. */
export function DietMark({ type, className }: { type: string; className?: string }) {
  const tone = type === "veg" ? "border-leaf text-leaf" : type === "egg" ? "border-yolk text-yolk" : "border-chili text-chili";
  const label = type === "veg" ? "Vegetarian" : type === "egg" ? "Contains egg" : "Non-vegetarian";
  return (
    <span role="img" aria-label={label} title={label} className={cn("inline-flex size-3.5 shrink-0 items-center justify-center rounded-[3px] border-[1.5px]", tone, className)}>
      <span className="size-1.5 rounded-full bg-current" />
    </span>
  );
}

export function Spice({ level }: { level: number }) {
  return (
    <span className="inline-flex items-center gap-px" role="img" aria-label={`Spice level ${level} of 5`} title={`Spice ${level}/5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Flame key={i} className={cn("size-3", i <= level ? "fill-primary text-primary" : "text-border")} />
      ))}
    </span>
  );
}
