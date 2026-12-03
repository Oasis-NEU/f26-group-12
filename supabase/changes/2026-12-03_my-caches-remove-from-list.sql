-- My caches: let hiders clear a taken-down cache off their list.
--
-- NOT APPLIED YET. Run it once in the Supabase SQL Editor before merging
-- the My caches redesign (the page asks for the new column).
--
-- Why: My caches kept every cache you ever hid, so old taken-down ones
-- piled up under the active ones. Caches are never deleted (their finds
-- stay in people's journals and points), so "Remove from list" only sets
-- a flag that My caches reads. Nothing else on the site changes:
--   - the map, search and cache pages already leave taken-down caches out
--   - finds of it stay in journals, and their points still count
--   - the Profile page still counts it among the caches you've hidden
-- Removed caches stay one press away under "Show removed caches", where
-- "Put back in list" undoes it.
--
-- What this does, in plain language:
--   1. Adds caches.archived (true = removed from its hider's My caches
--      list), false for every cache that exists now.
--   2. Only a taken-down cache can be removed: whenever a cache is on the
--      map (is_active), archived is set back to false. So putting a cache
--      back on the map from Edit cache also puts it back in the list, and
--      the site can never hide a live cache from its own hider.
--   3. Lets logged-in people change archived. The existing "Creators can
--      update their own caches" rule keeps it to their own caches.

BEGIN;

ALTER TABLE public.caches ADD COLUMN archived boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.keep_active_caches_listed()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.is_active THEN
    NEW.archived := false;
  END IF;
  RETURN NEW;
END;
$$;

-- Trigger functions can't be called on their own, but don't leave it
-- callable through the API either.
REVOKE EXECUTE ON FUNCTION public.keep_active_caches_listed() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER caches_keep_active_listed
  BEFORE INSERT OR UPDATE OF is_active, archived ON public.caches
  FOR EACH ROW EXECUTE FUNCTION public.keep_active_caches_listed();

GRANT UPDATE (archived) ON public.caches TO authenticated;

COMMIT;
