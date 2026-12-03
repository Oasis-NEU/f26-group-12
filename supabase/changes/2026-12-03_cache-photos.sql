-- Cache photos: a public storage bucket that only the check-cache-photo Edge
-- Function can write to (after Claude has checked the photo), and rules so a
-- cache can only show a checked photo from its own hider's folder.
--
-- NOT APPLIED YET. Run ONCE, right after the feature/cache-photos pull
-- request is merged, and deploy the Edge Function
-- (supabase/functions/check-cache-photo) at the same time: Supabase
-- dashboard -> SQL Editor -> New query -> paste this whole file -> Run. It
-- runs as one transaction, so if anything fails, nothing changes. When it's
-- done, change the line above to "ALREADY APPLIED to the live database on
-- <date>. Don't run it again."
--
-- What this does, in plain language:
--
--   1. A storage bucket, cache-photos. Anyone can look at the photos in it
--      (they're shown on the map and cache pages), but nobody can upload to
--      it directly: there's no upload rule, so only the Edge Function (which
--      uses the service role) can. The function only saves a photo once
--      Claude has said it's OK to show. Files are JPEGs of at most 2 MB, in
--      a folder named after the hider's user id:
--        <user id>/<photo id>.jpg         the photo (at most 1600px)
--        <user id>/<photo id>-thumb.jpg   a small copy for cards (800px)
--      Hiders can see and delete the files in their own folder (to tidy up
--      a photo they replaced), and nobody else's.
--
--   2. caches.image holds that storage path ("<user id>/<photo id>.jpg"),
--      not a link, so it can never point at someone else's server. The old
--      photos that ship with the site ("/assets/krentzman-quad.jpeg") still
--      work. A trigger also checks that a new photo is in the cache's own
--      hider's folder and really is in the bucket (so it was checked).
--
--   3. create_cache accepts photos again (p_image), and hiders can change
--      caches.image again; both go through the rules above.
--
--   4. update_cache (Edit cache's save) can change the photo too:
--      p_change_image true sets it to p_image (null removes it); false, the
--      default, leaves it as it is.
--
--   5. photo_checks: one row each time someone asks the Edge Function to
--      check a photo, so it can allow 20 a day per person (each check costs
--      money). Locked like find_attempts: only the function uses it.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. The bucket and its rules
-- ---------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('cache-photos', 'cache-photos', true, 2097152, ARRAY['image/jpeg'])
ON CONFLICT (id) DO UPDATE
SET public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- No INSERT or UPDATE policy on purpose: only the Edge Function uploads.
CREATE POLICY "Hiders can see their own cache photos"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'cache-photos' AND (storage.foldername(name))[1] = (select auth.uid())::text);

CREATE POLICY "Hiders can delete their own cache photos"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'cache-photos' AND (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------------------------------------------------------------------------
-- 2. caches.image: a checked photo from the hider's own folder
-- ---------------------------------------------------------------------------
-- Every image saved so far fits this (the only one is a site asset), so it's
-- checked on existing rows too.
ALTER TABLE public.caches
  ADD CONSTRAINT image_path CHECK (
    image IS NULL
    OR image ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'
    OR image ~ '^/assets/[a-z0-9-]+\.(jpe?g|png|webp)$'
  );

CREATE FUNCTION public.check_cache_image()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF new.image IS NULL THEN
    RETURN new;
  END IF;
  IF tg_op = 'UPDATE' AND new.image IS NOT DISTINCT FROM old.image THEN
    RETURN new;
  END IF;
  -- Photos that ship with the site itself.
  IF new.image ~ '^/assets/' THEN
    RETURN new;
  END IF;
  IF new.created_by IS NULL OR split_part(new.image, '/', 1) <> new.created_by::text THEN
    RAISE EXCEPTION 'That photo isn''t one of yours.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM storage.objects
    WHERE bucket_id = 'cache-photos' AND name = new.image
  ) THEN
    RAISE EXCEPTION 'That photo hasn''t been checked yet.';
  END IF;
  RETURN new;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.check_cache_image() FROM public, anon, authenticated;

CREATE TRIGGER caches_image_check
  BEFORE INSERT OR UPDATE OF image ON public.caches
  FOR EACH ROW EXECUTE FUNCTION public.check_cache_image();

-- ---------------------------------------------------------------------------
-- 3. Photos allowed again in create_cache and direct updates
-- ---------------------------------------------------------------------------
GRANT UPDATE (image) ON public.caches TO authenticated;

-- The same as 2026-12-02_data-fixes.sql, but p_image is saved instead of
-- refused (the rules above check it).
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

  IF coalesce(array_length(v_hints, 1), 0) > 3 THEN
    RAISE EXCEPTION 'A cache can have at most 3 hints.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('create_cache'), hashtext(v_user::text));
  IF (
    SELECT count(*) FROM public.caches
    WHERE created_by = v_user AND created_at > now() - interval '1 day'
  ) >= max_per_day THEN
    RAISE EXCEPTION 'You can hide up to 10 caches a day. Try again tomorrow.';
  END IF;

  INSERT INTO public.caches
    (title, description, latitude, longitude, location_name, difficulty, image, created_by)
  VALUES
    (p_title, p_description, p_latitude, p_longitude, p_location_name, p_difficulty, p_image, v_user)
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

-- ---------------------------------------------------------------------------
-- 4. update_cache can change the photo
-- ---------------------------------------------------------------------------
-- New arguments, so the old one goes first.
DROP FUNCTION public.update_cache(uuid, text, double precision, double precision, smallint, text, text, text[]);

CREATE FUNCTION public.update_cache(
  p_cache_id uuid,
  p_title text,
  p_latitude double precision,
  p_longitude double precision,
  p_difficulty smallint,
  p_description text DEFAULT NULL,
  p_location_name text DEFAULT NULL,
  p_hints text[] DEFAULT '{}',
  p_change_image boolean DEFAULT false,
  p_image text DEFAULT NULL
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
      difficulty = p_difficulty,
      image = CASE WHEN p_change_image THEN p_image ELSE image END
  WHERE id = p_cache_id
    AND created_by = auth.uid();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Nothing was saved.';
  END IF;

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

REVOKE EXECUTE ON FUNCTION public.update_cache(uuid, text, double precision, double precision, smallint, text, text, text[], boolean, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.update_cache(uuid, text, double precision, double precision, smallint, text, text, text[], boolean, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 5. A daily limit on photo checks
-- ---------------------------------------------------------------------------
CREATE TABLE public.photo_checks (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE
);
CREATE INDEX photo_checks_recent ON public.photo_checks (user_id, created_at);

ALTER TABLE public.photo_checks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.photo_checks FROM anon, authenticated;

COMMIT;
