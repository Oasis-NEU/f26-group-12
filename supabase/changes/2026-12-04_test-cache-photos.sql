-- Photos for the test caches.
--
-- ALREADY APPLIED to the live database on 2026-12-04 (all seven test caches
-- have a photo). Running it again changes nothing: each line only fills in
-- a cache that still has no photo. The photo files ship with the site, so
-- the deployed site shows them once this branch is merged.
--
-- What this does, in plain language:
--
--   Six of the seven test caches have no photo, so their cards and pages
--   look empty. This gives each one a photo of its spot that ships with
--   the site (frontend/public/assets/), the same way Krentzman Corner
--   already has one. Only the image column changes, only on these six
--   test caches (the 0000…000N ids from the seed data), and only where
--   it's still empty, so a photo someone uploaded is never replaced.
--   Nothing is deleted, and no table, policy or function changes.
--
--   The database already accepts these paths: the image_path check and
--   the caches_image_check trigger allow site photos in /assets/.
--
--   Five photos are from Wikimedia Commons (CC BY-SA); the cache page
--   credits them under the photo (SITE_PHOTO_CREDITS in
--   frontend/src/lib/cachePhoto.js). Snell Library is the team's own photo.
--
-- To undo: set image back to NULL for these six ids.

UPDATE public.caches SET image = '/assets/snell-library.jpeg'
  WHERE id = '00000000-0000-0000-0000-000000000001' AND (image IS NULL OR image = '');  -- Snell Study Break

UPDATE public.caches SET image = '/assets/centennial-common.jpeg'
  WHERE id = '00000000-0000-0000-0000-000000000002' AND (image IS NULL OR image = '');  -- Common Ground

UPDATE public.caches SET image = '/assets/curry-student-center.jpeg'
  WHERE id = '00000000-0000-0000-0000-000000000003' AND (image IS NULL OR image = '');  -- Curry Crawl

UPDATE public.caches SET image = '/assets/marino-center.jpeg'
  WHERE id = '00000000-0000-0000-0000-000000000005' AND (image IS NULL OR image = '');  -- Marino Mile

UPDATE public.caches SET image = '/assets/isec-bridge.jpeg'
  WHERE id = '00000000-0000-0000-0000-000000000006' AND (image IS NULL OR image = '');  -- Across the Tracks

UPDATE public.caches SET image = '/assets/matthews-arena.jpeg'
  WHERE id = '00000000-0000-0000-0000-000000000007' AND (image IS NULL OR image = '');  -- Matthews Mystery

-- Check: all seven should now have a photo.
SELECT id, title, image FROM public.caches
  WHERE id::text LIKE '00000000-0000-0000-0000-00000000000_' ORDER BY id;
