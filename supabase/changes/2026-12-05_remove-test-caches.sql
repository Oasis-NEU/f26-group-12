-- Remove the seven test caches, now that real caches are on the map.
--
-- ALREADY APPLIED to the live database on 2026-12-05. Don't run it again
-- (it would stop with an error and change nothing, since the seven caches
-- are gone).
--
-- What this does, in plain language:
--   The seven test caches from supabase/seed.sql (Snell Study Break, Common
--   Ground, Curry Crawl, Krentzman Corner, Marino Mile, Across the Tracks,
--   Matthews Mystery) are deleted. Their secret codes are public in this
--   repo, so anyone could "find" them without going there.
--
--   This is a one-time exception to "caches are never deleted", agreed on
--   2026-12-05: they're test data, not caches anyone hid. Real caches are
--   still only ever taken down (is_active = false).
--
--   Deleting a cache also deletes, automatically (ON DELETE CASCADE in
--   schema.sql): its hints, its secret code, every find logged on it (so
--   points earned from these caches come off the leaderboard), wrong-code
--   attempts on it, and favorites of it. Messages about it would stay, with
--   no cache. Their photos are files in the site (frontend/public/assets/),
--   not uploads, so nothing in Storage needs deleting.
--
-- Safety: it deletes only these seven ids, and only caches with no hider
-- (the test caches were made without one). If anything other than exactly
-- seven caches would go, it stops and changes nothing.

-- 1. Optional: see what will go first (run this line on its own).
--   SELECT c.title, (SELECT count(*) FROM public.finds f WHERE f.cache_id = c.id) AS finds
--   FROM public.caches c WHERE c.id::text LIKE '00000000-0000-0000-0000-00000000000%';

BEGIN;

DO $$
DECLARE
  removed integer;
BEGIN
  DELETE FROM public.caches
  WHERE id IN (
    '00000000-0000-0000-0000-000000000001',  -- Snell Study Break
    '00000000-0000-0000-0000-000000000002',  -- Common Ground
    '00000000-0000-0000-0000-000000000003',  -- Curry Crawl
    '00000000-0000-0000-0000-000000000004',  -- Krentzman Corner
    '00000000-0000-0000-0000-000000000005',  -- Marino Mile
    '00000000-0000-0000-0000-000000000006',  -- Across the Tracks
    '00000000-0000-0000-0000-000000000007'   -- Matthews Mystery
  )
  AND created_by IS NULL;

  GET DIAGNOSTICS removed = ROW_COUNT;
  IF removed <> 7 THEN
    RAISE EXCEPTION 'Expected to remove 7 test caches, but it would remove %. Nothing was changed.', removed;
  END IF;
END
$$;

COMMIT;

-- 2. To check afterwards (should return no rows):
--   SELECT id, title FROM public.caches WHERE id::text LIKE '00000000-0000-0000-0000-00000000000%';
