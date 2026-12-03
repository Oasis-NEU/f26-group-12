-- Hide a cache in two steps: "Get your slip" at home, then "Place it" at
-- the spot.
--
-- NOT APPLIED YET. Run it once in the Supabase SQL Editor before merging
-- feature/split-hide-cache (the site asks for placed_at and calls the two
-- new functions).
--
-- Why: hiders fill in the details and print the slip at home (where the
-- printer is), then drop the pin standing at the spot. Until it's placed,
-- a cache has no spot and must never be on the map.
--
-- What this does, in plain language:
--   1. Adds caches.placed_at: when the cache was put on the map. Every
--      cache that exists now was placed when it was made, so it's set to
--      created_at. New caches made the old way (create_cache) get now().
--   2. A cache's latitude and longitude may be empty, but only while it
--      isn't placed, and a cache that isn't placed can't be on the map
--      (is_active). The database checks both, so no page can get it wrong.
--   3. start_cache(...) saves a cache's details, hints and secret code with
--      no spot, off the map. It counts toward the 10-caches-a-day limit,
--      like create_cache.
--   4. place_cache(...) gives one of your own unplaced caches its spot (and
--      optionally its place name and a photo), and puts it on the map. It
--      only works once per cache: after that, moving it is Edit cache's job.
-- Nothing is deleted. Finders still only see caches on the map (the map,
-- search and log_find already check is_active).

BEGIN;

-- 1. When it was put on the map.
ALTER TABLE public.caches ADD COLUMN placed_at timestamptz DEFAULT now();
UPDATE public.caches SET placed_at = created_at;

-- 2. No spot only while unplaced; unplaced never on the map.
ALTER TABLE public.caches ALTER COLUMN latitude DROP NOT NULL;
ALTER TABLE public.caches ALTER COLUMN longitude DROP NOT NULL;
ALTER TABLE public.caches
  ADD CONSTRAINT placed_has_spot CHECK (placed_at IS NULL OR (latitude IS NOT NULL AND longitude IS NOT NULL));
ALTER TABLE public.caches
  ADD CONSTRAINT unplaced_not_on_map CHECK (placed_at IS NOT NULL OR NOT is_active);

-- 3. Step 1: details, hints and code, no spot.
CREATE FUNCTION public.start_cache(
  p_title text,
  p_difficulty smallint DEFAULT 1,
  p_description text DEFAULT NULL,
  p_hints text[] DEFAULT '{}',
  p_secret_code text DEFAULT NULL
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_code text := upper(trim(coalesce(p_secret_code, public.generate_secret_code())));
  v_hints text[] := coalesce(p_hints, '{}');
  v_cache_id uuid;
  v_hint text;
  v_order smallint := 0;
  max_per_day constant integer := 10;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'You need to be logged in to add a cache.';
  END IF;

  IF coalesce(array_length(v_hints, 1), 0) > 3 THEN
    RAISE EXCEPTION 'A cache can have at most 3 hints.';
  END IF;

  -- The same lock and limit as create_cache, so the two can't be mixed to
  -- get past 10 a day.
  PERFORM pg_advisory_xact_lock(hashtext('create_cache'), hashtext(v_user::text));
  IF (
    SELECT count(*) FROM public.caches
    WHERE created_by = v_user AND created_at > now() - interval '1 day'
  ) >= max_per_day THEN
    RAISE EXCEPTION 'You can hide up to 10 caches a day. Try again tomorrow.';
  END IF;

  INSERT INTO public.caches
    (title, description, difficulty, created_by, is_active, placed_at)
  VALUES
    (p_title, p_description, p_difficulty, v_user, false, NULL)
  RETURNING id INTO v_cache_id;

  INSERT INTO public.cache_secrets (cache_id, secret_code)
  VALUES (v_cache_id, v_code);

  FOREACH v_hint IN ARRAY v_hints LOOP
    IF nullif(trim(v_hint), '') IS NOT NULL THEN
      v_order := v_order + 1;
      INSERT INTO public.hints (cache_id, hint_order, hint_text)
      VALUES (v_cache_id, v_order, trim(v_hint));
    END IF;
  END LOOP;

  RETURN json_build_object('cache_id', v_cache_id, 'secret_code', v_code);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.start_cache(text, smallint, text, text[], text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_cache(text, smallint, text, text[], text) TO authenticated;

-- 4. Step 2: the spot, and onto the map.
CREATE FUNCTION public.place_cache(
  p_cache_id uuid,
  p_latitude double precision,
  p_longitude double precision,
  p_location_name text DEFAULT NULL,
  p_image text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'You need to be logged in to place a cache.';
  END IF;
  IF p_latitude IS NULL OR p_longitude IS NULL THEN
    RAISE EXCEPTION 'Place the pin first.';
  END IF;

  -- Only your own cache, and only while it isn't placed yet. The photo is
  -- still checked by caches_image_check (your own folder, really uploaded).
  UPDATE public.caches
  SET latitude = p_latitude,
      longitude = p_longitude,
      location_name = nullif(trim(p_location_name), ''),
      image = coalesce(p_image, image),
      placed_at = now(),
      is_active = true
  WHERE id = p_cache_id AND created_by = v_user AND placed_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Nothing was placed.';
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.place_cache(uuid, double precision, double precision, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.place_cache(uuid, double precision, double precision, text, text) TO authenticated;

COMMIT;
