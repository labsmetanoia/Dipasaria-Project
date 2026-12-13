-- Two-step login for owners (launch readiness R4, Gate 1). An owner signs in with email and password, then with a
-- 6-digit code from an authenticator app; only then does Supabase mark the session aal2. The back-office already
-- refuses aal1 sessions; this makes the database's row-level security refuse them too, so a stolen password cannot
-- be used to read or change data directly through the Supabase API.
--
-- Run once in the Supabase SQL editor after deploying the code that adds the second step (supabase/schema.sql has
-- the same definition, so re-running schema.sql does the same). Safe to run more than once.
--
-- Undo (back to password-only for the database):
--   create or replace function is_admin() returns boolean language sql stable security definer set search_path = public as $$
--     select exists (select 1 from admins where user_id = auth.uid());
--   $$;
create or replace function is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2' and exists (select 1 from admins where user_id = auth.uid());
$$;
