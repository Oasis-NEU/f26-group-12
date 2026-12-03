-- Data fixes: one source for points, find stats for hiders, a limit on
-- guessing codes, a daily limit on hiding caches, text length limits, and
-- saving Edit cache in one go.
--
-- NOT APPLIED YET. Run ONCE, right after the feature/data-fixes pull request
-- is merged (the new site code expects it, and the old site code doesn't
-- understand the new log_find): Supabase dashboard -> SQL Editor -> New
-- query -> paste this whole file -> Run. It runs as one transaction, so if
-- anything fails, nothing changes. When it's done, change the line above to
-- "ALREADY APPLIED to the live database on <date>. Don't run it again."
--
-- What this does, in plain language:
--
--   1. Points are stored on each find (finds.points), copied from the
--      cache's difficulty when it's found. So a hider changing the
--      difficulty later doesn't change anyone's points, and a cache being
--      taken down doesn't take points away. The leaderboard, the account
--      menu, the Journal and "Find logged!" all add up the same column.
--      Finders can't change it (they may only update rating, journal_note
--      and photo).
--
--   2. my_cache_stats(): for the person asking, each of their caches' find
--      count and average rating (totals only, never who found it). For
--      My caches. People can only read their own finds, so the page can't
--      count other people's finds itself.
--
--   3. Guessing codes: log_find now allows 10 wrong codes per person per
--      cache per hour. Wrong tries are kept in find_attempts (nobody can
--      read or write that table directly; only log_find uses it) and
--      deleted after a day. Because a raised error would also undo saving
--      the wrong try, log_find now answers with a small JSON object
--      instead of raising for a wrong code:
--        {"status": "found", "find_id": 12, "points": 3}
--        {"status": "wrong-code", "tries_left": 7}
--        {"status": "too-many-tries", "retry_at": "2026-12-02T21:15:00Z"}
--      The other problems (logged out, taken down, your own cache, already
--      logged) still raise errors with the same wording as before.
--
--   4. Hiding: create_cache allows 10 new caches per person per day (so
--      one account can't flood the map), and refuses photos for now
--      (p_image): a photo link could point at anyone's server and show
--      them who views the cache. Hiders also can't change caches.image
--      directly any more. Photo upload (its own branch) brings photos back,
--      limited to our own storage.
--
--   5. Length limits, the same as the forms (frontend/src/lib/hideCache.js,
--      logFind.js, auth.js): title 1-80 characters, description 500, place
--      80, hint 1-200, journal note 500, username 1-30 (if
--      2026-11-26_username-length.sql hasn't been run, this adds it). And
--      latitude/longitude must be real map coordinates. These are added
--      "NOT VALID": they hold for every new or changed row, but don't check
--      rows already saved, so old test data can't make this fail.
--
--   6. update_cache(): Edit cache saves the cache and its hints in one go
--      (all or nothing), instead of several separate requests. It runs
--      with the caller's own permissions (SECURITY INVOKER), so it can only
--      do what the hider could already do: change their own cache and its
--      hints.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Points stored on each find
-- ---------------------------------------------------------------------------
ALTER TABLE public.finds ADD COLUMN points smallint;

-- Existing finds get their cache's difficulty as it is today.
UPDATE public.finds f
SET points = c.difficulty
FROM public.caches c
WHERE c.id = f.cache_id;

ALTER TABLE public.finds ALTER COLUMN points SET NOT NULL;
ALTER TABLE public.finds ADD CONSTRAINT points_range CHECK (points >= 1 AND points <= 5);
-- (No grant change: finders' UPDATE grant is only rating, journal_note and
-- photo, and their SELECT grant is on the whole table, so they can read
-- their own finds' points but not change them.)

-- The leaderboard adds up finds.points (same columns and rules as
-- 2026-11-27_leaderboard.sql otherwise).
CREATE OR REPLACE FUNCTION public.leaderboard(p_limit integer DEFAULT 50)
RETURNS TABLE (rank integer, username text, points integer, finds integer, is_me boolean, in_top boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH totals AS (
    SELECT
      f.finder_id,
      sum(f.points)::integer AS points,
      count(*)::integer AS finds,
      max(f.created_at) AS reached_at
    FROM public.finds f
    GROUP BY f.finder_id
  ),
  ranked AS (
    SELECT
      rank() OVER (ORDER BY t.points DESC)::integer AS rank,
      row_number() OVER (ORDER BY t.points DESC, t.reached_at ASC, p.username) AS place,
      p.username,
      t.points,
      t.finds,
      coalesce(p.id = auth.uid(), false) AS is_me
    FROM totals t
    JOIN public.profiles p ON p.id = t.finder_id
  ),
  list_size AS (
    SELECT least(greatest(coalesce(p_limit, 50), 1), 100) AS n
  )
  SELECT r.rank, r.username, r.points, r.finds, r.is_me, r.place <= s.n
  FROM ranked r
  CROSS JOIN list_size s
  WHERE r.place <= s.n
     OR r.is_me
  ORDER BY r.place
$$;

REVOKE EXECUTE ON FUNCTION public.leaderboard(integer) FROM public;
GRANT EXECUTE ON FUNCTION public.leaderboard(integer) TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Find stats for the hider's own caches (My caches)
-- ---------------------------------------------------------------------------
CREATE FUNCTION public.my_cache_stats()
RETURNS TABLE (cache_id uuid, find_count integer, average_rating numeric, rating_count integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    c.id,
    count(f.id)::integer,
    round(avg(f.rating)::numeric, 1),
    count(f.rating)::integer
  FROM public.caches c
  LEFT JOIN public.finds f ON f.cache_id = c.id
  WHERE c.created_by = auth.uid()
  GROUP BY c.id
$$;

REVOKE EXECUTE ON FUNCTION public.my_cache_stats() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.my_cache_stats() TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. A limit on guessing codes
-- ---------------------------------------------------------------------------
CREATE TABLE public.find_attempts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  finder_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  cache_id uuid NOT NULL REFERENCES public.caches(id) ON DELETE CASCADE
);
CREATE INDEX find_attempts_recent ON public.find_attempts (finder_id, cache_id, created_at);

-- Locked: RLS on with no policies, and no grants. Only log_find (SECURITY
-- DEFINER) reads and writes it.
ALTER TABLE public.find_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.find_attempts FROM anon, authenticated;

-- The return type changes (bigint -> json), so it has to be dropped first.
DROP FUNCTION public.log_find(uuid, text, smallint, text, text);

CREATE FUNCTION public.log_find(
  p_cache_id uuid,
  p_secret_code text,
  p_rating smallint DEFAULT NULL,
  p_journal_note text DEFAULT NULL,
  p_photo text DEFAULT NULL
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_cache public.caches%ROWTYPE;
  v_find_id bigint;
  v_tries integer;
  v_oldest timestamptz;
  max_tries constant integer := 10;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'You need to be logged in to log a find.';
  END IF;

  SELECT * INTO v_cache FROM public.caches WHERE id = p_cache_id;
  IF NOT FOUND OR NOT v_cache.is_active THEN
    RAISE EXCEPTION 'This cache isn''t active.';
  END IF;

  IF v_cache.created_by = v_user THEN
    RAISE EXCEPTION 'You hid this cache, so you can''t log it as a find.';
  END IF;

  -- Checked before the code, so someone who's already logged it doesn't
  -- use up tries.
  IF EXISTS (SELECT 1 FROM public.finds WHERE cache_id = p_cache_id AND finder_id = v_user) THEN
    RAISE EXCEPTION 'You''ve already logged this cache!';
  END IF;

  -- One request at a time per person and cache, so firing many at once
  -- can't get past the count below.
  PERFORM pg_advisory_xact_lock(hashtext(v_user::text), hashtext(p_cache_id::text));

  -- Old tries are forgotten after a day.
  DELETE FROM public.find_attempts
  WHERE finder_id = v_user AND created_at < now() - interval '1 day';

  SELECT count(*), min(created_at) INTO v_tries, v_oldest
  FROM public.find_attempts
  WHERE finder_id = v_user
    AND cache_id = p_cache_id
    AND created_at > now() - interval '1 hour';

  IF v_tries >= max_tries THEN
    RETURN json_build_object('status', 'too-many-tries', 'retry_at', v_oldest + interval '1 hour');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.cache_secrets s
    WHERE s.cache_id = p_cache_id
      AND s.secret_code = upper(trim(p_secret_code))
  ) THEN
    INSERT INTO public.find_attempts (finder_id, cache_id) VALUES (v_user, p_cache_id);
    RETURN json_build_object('status', 'wrong-code', 'tries_left', max_tries - v_tries - 1);
  END IF;

  INSERT INTO public.finds (cache_id, finder_id, rating, journal_note, photo, points)
  VALUES (p_cache_id, v_user, p_rating, p_journal_note, p_photo, v_cache.difficulty)
  RETURNING id INTO v_find_id;

  RETURN json_build_object('status', 'found', 'find_id', v_find_id, 'points', v_cache.difficulty);
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'You''ve already logged this cache!';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.log_find(uuid, text, smallint, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.log_find(uuid, text, smallint, text, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. Hiding: 10 new caches a day, and no photo links for now
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_cache(
  p_title text,
  p_latitude double precision,
  p_longitude double precision,
  p_difficulty smallint DEFAULT 1,
  p_description text DEFAULT NULL,
  p_location_name text DEFAULT NULL,
  p_image text DEFAULT NULL,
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

  IF p_image IS NOT NULL THEN
    RAISE EXCEPTION 'Photos can''t be added to caches yet.';
  END IF;

  IF coalesce(array_length(v_hints, 1), 0) > 3 THEN
    RAISE EXCEPTION 'A cache can have at most 3 hints.';
  END IF;

  -- One at a time per person, so many requests at once can't get past the
  -- daily count.
  PERFORM pg_advisory_xact_lock(hashtext('create_cache'), hashtext(v_user::text));
  IF (
    SELECT count(*) FROM public.caches
    WHERE created_by = v_user AND created_at > now() - interval '1 day'
  ) >= max_per_day THEN
    RAISE EXCEPTION 'You can hide up to 10 caches a day. Try again tomorrow.';
  END IF;

  INSERT INTO public.caches
    (title, description, latitude, longitude, location_name, difficulty, created_by)
  VALUES
    (p_title, p_description, p_latitude, p_longitude, p_location_name, p_difficulty, v_user)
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
-- (CREATE OR REPLACE keeps create_cache's existing grants: authenticated
-- only.)

-- Hiders can still change everything else on their own caches.
REVOKE UPDATE (image) ON public.caches FROM authenticated;

-- ---------------------------------------------------------------------------
-- 5. Length limits and real coordinates (new and changed rows only)
-- ---------------------------------------------------------------------------
ALTER TABLE public.caches
  ADD CONSTRAINT title_length CHECK (btrim(title) <> '' AND char_length(title) <= 80) NOT VALID,
  ADD CONSTRAINT description_length CHECK (char_length(description) <= 500) NOT VALID,
  ADD CONSTRAINT location_name_length CHECK (char_length(location_name) <= 80) NOT VALID,
  -- NaN fails this too (it's bigger than every number in Postgres).
  ADD CONSTRAINT real_coordinates CHECK (
    latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180
  ) NOT VALID;

ALTER TABLE public.hints
  ADD CONSTRAINT hint_text_length CHECK (btrim(hint_text) <> '' AND char_length(hint_text) <= 200) NOT VALID;

ALTER TABLE public.finds
  ADD CONSTRAINT journal_note_length CHECK (char_length(journal_note) <= 500) NOT VALID;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'username_length' AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT username_length CHECK (btrim(username) <> '' AND char_length(username) <= 30) NOT VALID;
  END IF;
END;
$$;

-- ---------------------------------------------------------------------------
-- 6. Saving Edit cache in one go
-- ---------------------------------------------------------------------------
-- Changes the cache's details and replaces its hints, all or nothing.
-- p_hints: up to 3; blank ones are skipped and the rest numbered 1, 2, 3.
-- Runs as the caller (SECURITY INVOKER), so the caches and hints rules
-- (RLS and grants) still decide what they may change.
CREATE FUNCTION public.update_cache(
  p_cache_id uuid,
  p_title text,
  p_latitude double precision,
  p_longitude double precision,
  p_difficulty smallint,
  p_description text DEFAULT NULL,
  p_location_name text DEFAULT NULL,
  p_hints text[] DEFAULT '{}'
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_hints text[] := coalesce(p_hints, '{}');
  v_hint text;
  v_order smallint := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'You need to be logged in to change a cache.';
  END IF;

  IF coalesce(array_length(v_hints, 1), 0) > 3 THEN
    RAISE EXCEPTION 'A cache can have at most 3 hints.';
  END IF;

  UPDATE public.caches
  SET title = p_title,
      description = p_description,
      latitude = p_latitude,
      longitude = p_longitude,
      location_name = p_location_name,
      difficulty = p_difficulty
  WHERE id = p_cache_id
    AND created_by = auth.uid();

  -- RLS doesn't raise an error when it blocks an update; it just changes
  -- nothing. Say so, rather than seeming to save.
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Nothing was saved.';
  END IF;

  -- Replace the hints. (is_ai_generated goes back to false; nothing sets it
  -- yet.)
  DELETE FROM public.hints WHERE cache_id = p_cache_id;
  FOREACH v_hint IN ARRAY v_hints LOOP
    IF nullif(trim(v_hint), '') IS NOT NULL THEN
      v_order := v_order + 1;
      INSERT INTO public.hints (cache_id, hint_order, hint_text)
      VALUES (p_cache_id, v_order, trim(v_hint));
    END IF;
  END LOOP;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.update_cache(uuid, text, double precision, double precision, smallint, text, text, text[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.update_cache(uuid, text, double precision, double precision, smallint, text, text, text[]) TO authenticated;

COMMIT;
