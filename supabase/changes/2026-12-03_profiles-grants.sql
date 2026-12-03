-- Profiles: let the site read usernames again, and let people change
-- their own username.
--
-- ALREADY APPLIED to the live database on 2026-12-03. Don't run it again.
--
-- Why: on the live database (checked 2026-12-03), anon and authenticated
-- had lost SELECT and UPDATE on public.profiles (only TRUNCATE,
-- REFERENCES, TRIGGER and MAINTAIN were left). None of our change files
-- did it, so it happened in the dashboard or on Supabase's side. Without
-- SELECT, nothing can read a username:
--   - the Profile page says "Your profile couldn't load"
--   - the account menu shows no name or points (it fails quietly)
--   - sign-up can't check a username is free first (the database still
--     refuses a taken one when the account is made)
-- and without UPDATE, "Edit username" can't save. The leaderboard still
-- worked because its function runs as its owner.
--
-- What this does, in plain language:
--   1. Anyone can read profiles again (usernames are public: the "Profiles
--      are viewable by everyone" rule already says so).
--   2. Logged-in people can change only the username column, and the
--      "Users can update their own profile" rule keeps it to their own row.
--      avatar_url and the rest can't be changed from the site (avatar_url
--      isn't used anywhere, and a link anyone could set is a risk).
-- Nobody can add or delete profiles: the signup trigger makes them.

BEGIN;

GRANT SELECT ON public.profiles TO anon, authenticated;
GRANT UPDATE (username) ON public.profiles TO authenticated;

COMMIT;
