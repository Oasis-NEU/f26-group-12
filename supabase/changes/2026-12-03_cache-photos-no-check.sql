-- Cache photos without a check: hiders upload their photos straight to the
-- cache-photos bucket, and nobody checks or reviews them (decided
-- 2026-12-03: an automatic check needed paid API credits, and a review
-- queue was too much to build before Demo Day).
--
-- Runs after 2026-12-03_cache-photos.sql (already applied), which made the
-- bucket, the rules on caches.image and the photo_checks table.
--
-- NOT APPLIED YET. Run ONCE, right after the feature/cache-photos pull
-- request is merged: Supabase dashboard -> SQL Editor -> New query -> paste
-- this whole file -> Run. It runs as one transaction, so if anything fails,
-- nothing changes. When it's done, change the line above to "ALREADY
-- APPLIED to the live database on <date>. Don't run it again."
--
-- What this does, in plain language:
--
--   1. Logged-in people can upload photos to the cache-photos bucket, but
--      only into their own folder ("<their user id>/..."), only with the
--      names the site uses ("<photo id>.jpg" and "<photo id>-thumb.jpg"),
--      and never over an existing file. The bucket already only takes JPEGs
--      of at most 2 MB. Anyone can still view the photos (the bucket is
--      public), and hiders can still delete their own.
--
--   2. The rule on caches.image is unchanged (a photo from the bucket, in
--      the cache's own hider's folder), only its message no longer says the
--      photo hasn't been "checked".
--
--   3. photo_checks (the daily limit on checks) is no longer used, so it's
--      removed.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Uploads into your own folder
-- ---------------------------------------------------------------------------
CREATE POLICY "Hiders can upload cache photos to their own folder"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'cache-photos'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
    AND name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}(-thumb)?\.jpg$'
  );

-- ---------------------------------------------------------------------------
-- 2. The caches.image rule, with a new message
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.check_cache_image()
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
    RAISE EXCEPTION 'That photo hasn''t been uploaded yet.';
  END IF;
  RETURN new;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.check_cache_image() FROM public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. photo_checks is no longer used
-- ---------------------------------------------------------------------------
DROP TABLE public.photo_checks;

COMMIT;
