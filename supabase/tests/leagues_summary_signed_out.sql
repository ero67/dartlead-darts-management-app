-- Self-check for 20261228120000_leagues_summary_signed_out.sql. One transaction, rolled back.
-- Runs on staging through the Supabase MCP execute_sql. Expect the last row: ALL ASSERTS PASSED

BEGIN;

INSERT INTO auth.users (id, email, raw_app_meta_data, raw_user_meta_data) VALUES
  ('00000000-0000-0000-0000-0000000005a1', 'owner@summary.test', '{"role":"manager"}', '{}'),
  ('00000000-0000-0000-0000-0000000005a2', 'applicant@summary.test', '{}', '{}'),
  ('00000000-0000-0000-0000-0000000005a3', 'stranger@summary.test', '{}', '{}');
INSERT INTO public.leagues (id, name, created_by, is_public, deleted) VALUES
  ('5a000000-0000-0000-0000-000000000001', 'Public', '00000000-0000-0000-0000-0000000005a1', true, false),
  ('5a000000-0000-0000-0000-000000000002', 'Private', '00000000-0000-0000-0000-0000000005a1', false, false),
  ('5a000000-0000-0000-0000-000000000003', 'Deleted', '00000000-0000-0000-0000-0000000005a1', true, true);
INSERT INTO public.players (id, name, owner_id) VALUES
  ('5a100000-0000-0000-0000-000000000001', 'Leader Lee', '00000000-0000-0000-0000-0000000005a1');
INSERT INTO public.league_members (league_id, player_id) VALUES
  ('5a000000-0000-0000-0000-000000000001', '5a100000-0000-0000-0000-000000000001');
INSERT INTO public.league_leaderboard (league_id, player_id, total_points) VALUES
  ('5a000000-0000-0000-0000-000000000001', '5a100000-0000-0000-0000-000000000001', 12);
INSERT INTO public.league_registrations (league_id, user_id, player_name) VALUES
  ('5a000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000005a2', 'Applicant'),
  ('5a000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000005a2', 'Applicant');

CREATE FUNCTION pg_temp.act_as(u text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;
-- How many of the test leagues the caller sees, and how many are flagged.
CREATE FUNCTION pg_temp.seen() RETURNS text LANGUAGE sql AS $$
  SELECT count(*) || ' seen, ' || count(*) FILTER (WHERE has_registrations) || ' flagged'
  FROM public.get_leagues_summary() WHERE league_id::text LIKE '5a000000%';
$$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pg_temp TO authenticated, anon;

-- Signed out: the summary works, shows public leagues only, and says nothing about requests.
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SET LOCAL ROLE anon;
DO $$ BEGIN
  ASSERT pg_temp.seen() = '1 seen, 0 flagged', 'anon: ' || pg_temp.seen();
  ASSERT (SELECT member_count = 1 AND leader_name = 'Leader Lee' AND leader_points = 12
    FROM public.get_leagues_summary() WHERE league_id = '5a000000-0000-0000-0000-000000000001'), 'anon must get the count and the leader';
END $$;
DO $$ BEGIN
  PERFORM 1 FROM public.league_registrations;
  RAISE EXCEPTION 'registrations readable by anon';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;
RESET ROLE;

-- Signed in, as before: requests are flagged for the league's manager and the applicant, not for others.
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000005a1');
SET LOCAL ROLE authenticated;
DO $$ BEGIN ASSERT pg_temp.seen() = '2 seen, 2 flagged', 'owner: ' || pg_temp.seen(); END $$;
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000005a2');
DO $$ BEGIN ASSERT pg_temp.seen() = '2 seen, 2 flagged', 'applicant: ' || pg_temp.seen(); END $$;
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000005a3');
DO $$ BEGIN ASSERT pg_temp.seen() = '2 seen, 0 flagged', 'stranger: ' || pg_temp.seen(); END $$;
RESET ROLE;

SELECT 'ALL ASSERTS PASSED' AS result;
ROLLBACK;
