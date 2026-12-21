-- Idempotent merge of the official Twiggy Genie dataset from the import_* landing
-- tables into the catalogue. Safe to run any number of times: rows are upserted by
-- their official id, duplicate landing rows collapse, and the landing tables are
-- emptied afterwards. Descriptions are stored byte-for-byte (they are untrusted data).
INSERT INTO public.restaurants (id, name, city, cuisine, description, lat, lng, rating, open_hours, is_open, price_band)
SELECT DISTINCT ON (id) id, name, city, cuisine, COALESCE(description, ''), lat::double precision, lng::double precision,
       rating::numeric(2,1), open_hours, lower(is_open) = 'true', price_band::integer
FROM public.import_restaurants WHERE id IS NOT NULL ORDER BY id
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, city = EXCLUDED.city, cuisine = EXCLUDED.cuisine,
  description = EXCLUDED.description, lat = EXCLUDED.lat, lng = EXCLUDED.lng, rating = EXCLUDED.rating,
  open_hours = EXCLUDED.open_hours, is_open = EXCLUDED.is_open, price_band = EXCLUDED.price_band;

INSERT INTO public.dishes (id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens, price, prep_minutes, rating)
SELECT DISTINCT ON (id) id, restaurant_id, name, veg_type, lower(jain_friendly) = 'true', spice_level::integer,
       COALESCE(string_to_array(NULLIF(allergens, ''), ';'), '{}'), price::integer, prep_minutes::integer, rating::numeric(2,1)
FROM public.import_dishes WHERE id IS NOT NULL ORDER BY id
ON CONFLICT (id) DO UPDATE SET restaurant_id = EXCLUDED.restaurant_id, name = EXCLUDED.name, veg_type = EXCLUDED.veg_type,
  jain_friendly = EXCLUDED.jain_friendly, spice_level = EXCLUDED.spice_level, allergens = EXCLUDED.allergens,
  price = EXCLUDED.price, prep_minutes = EXCLUDED.prep_minutes, rating = EXCLUDED.rating;

DELETE FROM public.import_restaurants;
DELETE FROM public.import_dishes;
