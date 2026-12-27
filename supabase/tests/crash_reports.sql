-- Self-check for 20261227120000_crash_reports.sql. One transaction, rolled back.
-- Runs on staging through the Supabase MCP execute_sql. Expect the last row: ALL ASSERTS PASSED

BEGIN;

INSERT INTO auth.users (id, email, raw_app_meta_data, raw_user_meta_data) VALUES
  ('00000000-0000-0000-0000-0000000ad0c1', 'a@crash.test', '{"role":"admin"}', '{}'),
  ('00000000-0000-0000-0000-0000000ad0d1', 'p@crash.test', '{}', '{}');
DELETE FROM public.crash_reports;

CREATE FUNCTION pg_temp.act_as(u text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;
CREATE FUNCTION pg_temp.raises(stmt text) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE stmt;
  RETURN false;
EXCEPTION WHEN OTHERS THEN
  RETURN true;
END $$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pg_temp TO authenticated, anon;

-- A visitor who is not signed in can report, but not read or write the table.
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SET LOCAL ROLE anon;
SELECT public.report_crash(jsonb_build_object('kind', 'render', 'message', 'boom', 'appVersion', '1.0.0', 'path', '/a', 'stack', repeat('x', 9000)));
SELECT public.report_crash('{"kind":"render","message":"boom","appVersion":"1.0.0","path":"/b"}');
SELECT public.report_crash('{"kind":"render","message":"boom","appVersion":"1.0.1"}');
SELECT public.report_crash('{"kind":"render","message":"same","componentStack":"\n    at h1 (<anonymous>)\n    at LeagueDetail (x.js:1:2)"}');
SELECT public.report_crash('{"kind":"render","message":"same","componentStack":"\n    div@\nLeagueDetail@https://x/y.js:3:4"}');
SELECT public.report_crash('{"kind":"render","message":"same","componentStack":"\n    at h1 (<anonymous>)\n    at MatchCard (x.js:1:2)"}');
SELECT public.report_crash('{}');
SELECT public.report_crash(NULL);
DO $$ BEGIN
  ASSERT pg_temp.raises('SELECT * FROM public.crash_reports'), 'anon can read crash reports';
  ASSERT pg_temp.raises($q$INSERT INTO public.crash_reports (fingerprint, kind, message) VALUES ('x', 'x', 'x')$q$), 'anon can insert directly';
END $$;
RESET ROLE;

DO $$ BEGIN
  ASSERT (SELECT count = 2 AND path = '/b' FROM public.crash_reports WHERE message = 'boom' AND app_version = '1.0.0'), 'same crash must be counted in one row';
  ASSERT (SELECT count(*) FROM public.crash_reports WHERE message = 'boom') = 2, 'another version is another row';
  ASSERT (SELECT array_agg(count ORDER BY count) FROM public.crash_reports WHERE message = 'same') = '{1,2}', 'rows must split by component';
  ASSERT (SELECT count FROM public.crash_reports WHERE message = 'Unknown error') = 2, 'an empty report must not fail';
END $$;

-- A signed-in player sees and deletes nothing.
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000ad0d1');
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM public.crash_reports) = 0, 'a player can read crash reports';
END $$;
DELETE FROM public.crash_reports;
RESET ROLE;
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM public.crash_reports) = 5, 'a player deleted crash reports';
END $$;

-- An admin reads and deletes.
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000ad0c1');
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM public.crash_reports) = 5, 'an admin cannot read crash reports';
END $$;
DELETE FROM public.crash_reports WHERE app_version = '1.0.1';
RESET ROLE;

-- Limits: long stacks are cut, old rows go, never more than 200 rows.
UPDATE public.crash_reports SET last_seen = now() - interval '91 days';
SELECT public.report_crash(jsonb_build_object('message', 'long', 'stack', repeat('x', 9000)));
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM public.crash_reports) = 1, 'rows older than 90 days must go';
  ASSERT (SELECT length(stack) FROM public.crash_reports) = 4000, 'a long stack must be cut';
END $$;
SELECT count(public.report_crash(jsonb_build_object('message', 'm' || n))) FROM generate_series(1, 230) n;
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM public.crash_reports) = 200, 'never more than 200 rows';
END $$;

SELECT 'ALL ASSERTS PASSED' AS result;
ROLLBACK;
