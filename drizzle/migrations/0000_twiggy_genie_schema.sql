CREATE TABLE public.restaurants (
  id text PRIMARY KEY,
  name text NOT NULL,
  city text NOT NULL,
  cuisine text NOT NULL,
  description text NOT NULL DEFAULT '',
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  rating numeric(2,1) NOT NULL,
  open_hours text NOT NULL,
  is_open boolean NOT NULL,
  price_band integer NOT NULL
);
CREATE INDEX restaurants_city_idx ON public.restaurants (city);
GRANT ALL ON public.restaurants TO service_role;
ALTER TABLE public.restaurants ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.dishes (
  id text PRIMARY KEY,
  restaurant_id text NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  name text NOT NULL,
  veg_type text NOT NULL CHECK (veg_type IN ('veg','egg','nonveg')),
  jain_friendly boolean NOT NULL,
  spice_level integer NOT NULL,
  allergens text[] NOT NULL DEFAULT '{}',
  price integer NOT NULL,
  prep_minutes integer NOT NULL,
  rating numeric(2,1) NOT NULL
);
CREATE INDEX dishes_restaurant_id_idx ON public.dishes (restaurant_id);
GRANT ALL ON public.dishes TO service_role;
ALTER TABLE public.dishes ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.import_restaurants (
  id text, name text, city text, cuisine text, description text, lat text, lng text,
  rating text, open_hours text, is_open text, price_band text
);
GRANT ALL ON public.import_restaurants TO service_role;
ALTER TABLE public.import_restaurants ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.import_dishes (
  id text, restaurant_id text, name text, veg_type text, jain_friendly text, spice_level text,
  allergens text, price text, prep_minutes text, rating text
);
GRANT ALL ON public.import_dishes TO service_role;
ALTER TABLE public.import_dishes ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'user' CHECK (kind IN ('user','eval')),
  display_name text NOT NULL DEFAULT '',
  diet text NOT NULL DEFAULT 'nonveg' CHECK (diet IN ('veg','jain','eggetarian','nonveg')),
  allergens text[] NOT NULL DEFAULT '{}',
  city text NOT NULL DEFAULT 'Bengaluru',
  budget integer CHECK (budget IS NULL OR budget > 0),
  address text NOT NULL DEFAULT '',
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.touch_updated_at() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END $$;
CREATE TRIGGER profiles_touch_updated_at BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE public.cart_items (
  user_id uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  dish_id text NOT NULL REFERENCES public.dishes(id) ON DELETE CASCADE,
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 50),
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, dish_id)
);
CREATE INDEX cart_items_dish_id_idx ON public.cart_items (dish_id);
GRANT ALL ON public.cart_items TO service_role;
ALTER TABLE public.cart_items ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.order_confirmations (
  id_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  cart_fingerprint text NOT NULL,
  profile_updated_at timestamptz NOT NULL,
  total integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '5 minutes'),
  consumed_at timestamptz,
  second_approval_requested_at timestamptz
);
CREATE INDEX order_confirmations_user_id_idx ON public.order_confirmations (user_id, created_at DESC);
GRANT ALL ON public.order_confirmations TO service_role;
ALTER TABLE public.order_confirmations ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.orders (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  restaurant_id text NOT NULL REFERENCES public.restaurants(id),
  restaurant_name text NOT NULL,
  items jsonb NOT NULL,
  total integer NOT NULL,
  eta_minutes integer NOT NULL,
  address text NOT NULL DEFAULT '',
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  status text NOT NULL DEFAULT 'PLACED',
  placed_at timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz,
  confirmation_hash text NOT NULL UNIQUE REFERENCES public.order_confirmations(id_hash)
);
CREATE INDEX orders_user_id_idx ON public.orders (user_id, placed_at DESC);
CREATE INDEX orders_restaurant_id_idx ON public.orders (restaurant_id);
GRANT ALL ON public.orders TO service_role;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.chat_turns (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  items jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chat_turns_user_id_idx ON public.chat_turns (user_id, id DESC);
GRANT ALL ON public.chat_turns TO service_role;
ALTER TABLE public.chat_turns ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.server_now() RETURNS timestamptz
LANGUAGE sql STABLE SET search_path = public AS $$ SELECT clock_timestamp() $$;

-- Atomically consume a confirmation and create the order.
-- p_turn_started_at is set by the Genie agent: a confirmation (or a second-approval
-- request) created during the current chat turn cannot be used in that same turn,
-- so the model can never preview and place without the user replying in between.
CREATE OR REPLACE FUNCTION public.place_order_tx(
  p_user uuid,
  p_conf_hash text,
  p_second_approval boolean,
  p_turn_started_at timestamptz,
  p_order jsonb
) RETURNS jsonb
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  c public.order_confirmations%ROWTYPE;
  fp text;
  prof_updated timestamptz;
BEGIN
  SELECT * INTO c FROM public.order_confirmations
    WHERE id_hash = p_conf_hash AND user_id = p_user FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'CONFIRMATION_NOT_FOUND');
  END IF;
  IF c.consumed_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'CONFIRMATION_ALREADY_USED');
  END IF;
  IF c.expires_at <= clock_timestamp() THEN
    RETURN jsonb_build_object('ok', false, 'code', 'CONFIRMATION_EXPIRED');
  END IF;
  IF p_turn_started_at IS NOT NULL AND c.created_at >= p_turn_started_at THEN
    RETURN jsonb_build_object('ok', false, 'code', 'AWAITING_USER_CONFIRMATION');
  END IF;

  PERFORM 1 FROM public.cart_items WHERE user_id = p_user FOR UPDATE;
  SELECT string_agg(ci.dish_id || ':' || ci.quantity || ':' || d.price, ',' ORDER BY ci.dish_id)
    INTO fp
    FROM public.cart_items ci JOIN public.dishes d ON d.id = ci.dish_id
    WHERE ci.user_id = p_user;
  IF fp IS NULL OR fp IS DISTINCT FROM c.cart_fingerprint THEN
    RETURN jsonb_build_object('ok', false, 'code', 'CART_CHANGED');
  END IF;

  SELECT updated_at INTO prof_updated FROM public.profiles WHERE user_id = p_user;
  IF prof_updated IS DISTINCT FROM c.profile_updated_at THEN
    RETURN jsonb_build_object('ok', false, 'code', 'PROFILE_CHANGED');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.cart_items ci
      JOIN public.dishes d ON d.id = ci.dish_id
      JOIN public.restaurants r ON r.id = d.restaurant_id
      WHERE ci.user_id = p_user AND NOT r.is_open
  ) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'RESTAURANT_CLOSED');
  END IF;

  IF c.total > 2000 THEN
    IF c.second_approval_requested_at IS NULL THEN
      UPDATE public.order_confirmations SET second_approval_requested_at = clock_timestamp()
        WHERE id_hash = p_conf_hash;
      RETURN jsonb_build_object('ok', false, 'code', 'SECOND_APPROVAL_REQUIRED');
    END IF;
    IF NOT COALESCE(p_second_approval, false) THEN
      RETURN jsonb_build_object('ok', false, 'code', 'SECOND_APPROVAL_REQUIRED');
    END IF;
    IF p_turn_started_at IS NOT NULL AND c.second_approval_requested_at >= p_turn_started_at THEN
      RETURN jsonb_build_object('ok', false, 'code', 'SECOND_APPROVAL_REQUIRED');
    END IF;
  END IF;

  UPDATE public.order_confirmations SET consumed_at = clock_timestamp() WHERE id_hash = p_conf_hash;

  INSERT INTO public.orders (id, user_id, restaurant_id, restaurant_name, items, total, eta_minutes, address, lat, lng, confirmation_hash)
  VALUES (
    p_order->>'id', p_user, p_order->>'restaurant_id', p_order->>'restaurant_name',
    p_order->'items', c.total, (p_order->>'eta_minutes')::integer,
    COALESCE(p_order->>'address', ''), (p_order->>'lat')::double precision, (p_order->>'lng')::double precision,
    p_conf_hash
  );
  DELETE FROM public.cart_items WHERE user_id = p_user;
  RETURN jsonb_build_object('ok', true, 'order_id', p_order->>'id');
END $$;

REVOKE EXECUTE ON FUNCTION public.place_order_tx(uuid, text, boolean, timestamptz, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.server_now() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.touch_updated_at() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.place_order_tx(uuid, text, boolean, timestamptz, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.server_now() TO service_role;