-- Profile icons: people can pick one of eight outdoor icons for their
-- circle (header, Profile, leaderboard) instead of their initials.
--
-- ALREADY APPLIED to the live database on 2026-12-04. Don't run it again.
-- (Checked afterwards: profiles.avatar_icon reads, and the leaderboard
-- function returns avatar_icon.)
--
-- What this does, in plain language:
--   1. Adds profiles.avatar_icon: empty (null) means initials; otherwise
--      it must be one of the eight names the site knows (the CHECK refuses
--      anything else, so nobody can put a link or other text there).
--      These names must match PROFILE_ICON_IDS in
--      frontend/src/lib/profileIcon.js.
--   2. Lets logged-in people change avatar_icon as well as username. The
--      "Users can update their own profile" rule already keeps it to their
--      own row. avatar_url still can't be changed from the site.
--   3. The leaderboard function also returns each person's avatar_icon (at
--      the end, after in_top), so the leaderboard can show their icon. Its
--      return columns change, so it has to be dropped and made again; it's
--      the same as 2026-12-02_data-fixes.sql's otherwise.
-- No photos are uploaded or stored.

BEGIN;

-- 1. The column
ALTER TABLE public.profiles ADD COLUMN avatar_icon text;
ALTER TABLE public.profiles ADD CONSTRAINT avatar_icon_choice CHECK (
  avatar_icon IS NULL
  OR avatar_icon IN ('paw', 'compass', 'tree', 'tent', 'mountain', 'leaf', 'bird', 'binoculars')
);

-- 2. Who can change it (SELECT is already granted on the whole table)
GRANT UPDATE (username, avatar_icon) ON public.profiles TO authenticated;

-- 3. The leaderboard, with avatar_icon
DROP FUNCTION public.leaderboard(integer);

CREATE FUNCTION public.leaderboard(p_limit integer DEFAULT 50)
RETURNS TABLE (rank integer, username text, points integer, finds integer, is_me boolean, in_top boolean, avatar_icon text)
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
      coalesce(p.id = auth.uid(), false) AS is_me,
      p.avatar_icon
    FROM totals t
    JOIN public.profiles p ON p.id = t.finder_id
  ),
  list_size AS (
    SELECT least(greatest(coalesce(p_limit, 50), 1), 100) AS n
  )
  SELECT r.rank, r.username, r.points, r.finds, r.is_me, r.place <= s.n, r.avatar_icon
  FROM ranked r
  CROSS JOIN list_size s
  WHERE r.place <= s.n
     OR r.is_me
  ORDER BY r.place
$$;

REVOKE EXECUTE ON FUNCTION public.leaderboard(integer) FROM public;
GRANT EXECUTE ON FUNCTION public.leaderboard(integer) TO anon, authenticated;

COMMIT;

-- To check afterwards (should list avatar_icon, and the leaderboard should
-- still load on the site):
--   SELECT column_name FROM information_schema.columns
--   WHERE table_schema = 'public' AND table_name = 'profiles';
