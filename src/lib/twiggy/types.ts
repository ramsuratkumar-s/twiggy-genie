import type { Diet, OrderStatus } from "./rules";

export interface Profile {
  user_id: string;
  kind: "user" | "eval";
  display_name: string;
  diet: Diet;
  allergens: string[];
  city: string;
  budget: number | null;
  address: string;
  lat: number;
  lng: number;
  updated_at: string;
}

export interface DishView {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
  eta_minutes: number;
  eligible: boolean;
  conflicts: string[];
}

export interface RestaurantView {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  description_flagged: boolean;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  distance_km: number;
  travel_minutes: number;
}

export interface RestaurantResult extends RestaurantView {
  eta_minutes: number | null;
  matching_dish_count: number;
  hidden_by_profile_count: number;
  top_dishes: DishView[];
}

export interface SearchResult {
  city: string;
  count: number;
  hidden_by_profile_count: number;
  restaurants: RestaurantResult[];
  /** Filled only when nothing matched: other dishes in the same city within the same limits. */
  alternatives: (DishView & { restaurant_name: string; cuisine: string })[];
}

export interface MenuResult {
  restaurant: RestaurantView;
  dishes: DishView[];
  hidden_by_profile_count: number;
}

export interface CartLine {
  dish_id: string;
  name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  veg_type: string;
  spice_level: number;
  allergens: string[];
  conflicts: string[];
}

export interface CartView {
  restaurant: { id: string; name: string; is_open: boolean } | null;
  items: CartLine[];
  item_count: number;
  total: number;
  eta_minutes: number | null;
  budget: number | null;
  over_budget: boolean;
  warnings: string[];
}

export interface OrderPreview {
  confirmation_id: string;
  expires_at: string;
  expires_in_seconds: number;
  restaurant: { id: string; name: string };
  items: CartLine[];
  total: number;
  eta_minutes: number;
  delivery_address: string;
  warnings: string[];
  over_budget: boolean;
  requires_second_approval: boolean;
}

export interface OrderView {
  order_id: string;
  status: OrderStatus;
  restaurant: { id: string; name: string };
  items: { dish_id: string; name: string; quantity: number; unit_price: number; line_total: number }[];
  total: number;
  eta_minutes: number;
  minutes_remaining: number;
  delivery_address: string;
  placed_at: string;
  cancellable: boolean;
  timeline: { status: string; at: string; reached: boolean }[];
}

export interface Usual {
  dish_id: string;
  name: string;
  restaurant_id: string;
  restaurant_name: string;
  times_ordered: number;
}
