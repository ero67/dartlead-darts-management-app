-- Self-check for 20261229120000_usage_counts.sql and 20261229130000_usage_stats_practice_games.sql. One transaction, rolled back.
-- Runs on staging through the Supabase MCP execute_sql. Expect the last row: ALL ASSERTS PASSED

BEGIN;

INSERT INTO auth.users (id, email, raw_app_meta_data, raw_user_meta_data) VALUES
  ('00000000-0000-0000-0000-0000000a5ad1', 'a@usage.test', '{"role":"admin"}', '{}'),
  ('00000000-0000-0000-0000-0000000a5b01', 'p@usage.test', '{}', '{}'),
  ('00000000-0000-0000-0000-0000000a5c01', 'm@usage.test', '{"role":"manager"}', '{}'),
  ('00000000-0000-0000-0000-0000000a5d01', 'h@usage.test', '{"role":"manager"}', '{}');
DELETE FROM public.usage_counts;

CREATE FUNCTION pg_temp.act_as(u text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;
-- The error a statement raises, NULL when it runs.
CREATE FUNCTION pg_temp.error(stmt text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE stmt;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RETURN SQLERRM;
END $$;
CREATE FUNCTION pg_temp.today() RETURNS date LANGUAGE sql AS $$
  SELECT (now() AT TIME ZONE 'Europe/Bratislava')::date;
$$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pg_temp TO authenticated, anon;

-- A visitor who is not signed in can count, and nothing else.
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SET LOCAL ROLE anon;
SELECT public.track_usage('{device_day,device_month,device_new}', 'android', '1.21.0');
SELECT public.track_usage('{device_day,device_month,device_new}', 'android', '1.21.0');
SELECT public.track_usage('{tv_open,nonsense,tv_open}', 'web', '1.21.0');
SELECT public.track_usage('{export}', 'ios', '1.21.0');
SELECT public.track_usage('{export}', NULL, '1.21.0');
SELECT public.track_usage(NULL, 'web', '1.21.0');
SELECT public.track_usage('{}', 'web', '1.21.0');
SELECT public.track_usage('{qr_open}', 'web', 'abc');
SELECT public.track_usage('{qr_open}', 'web', NULL);
SELECT public.track_usage('{qr_open}', 'web', '1.2.3; drop');
DO $$ BEGIN
  ASSERT pg_temp.error('SELECT * FROM public.usage_counts') LIKE 'permission denied%', 'anon can read the counts';
  ASSERT pg_temp.error($q$INSERT INTO public.usage_counts (day, event, platform, app_version) VALUES (now(), 'x', 'web', 'x')$q$) LIKE 'permission denied%', 'anon can insert directly';
  ASSERT pg_temp.error('SELECT public.get_usage_stats(30)') LIKE 'permission denied for function%', 'anon can call the report';
END $$;
RESET ROLE;

DO $$ BEGIN
  ASSERT NOT has_function_privilege('anon', 'public.get_usage_stats(integer)', 'EXECUTE'), 'anon holds EXECUTE on the report';
  ASSERT (SELECT count(*) = 3 AND bool_and(count = 2 AND platform = 'android' AND app_version = '1.21.0' AND day = pg_temp.today())
          FROM public.usage_counts WHERE event LIKE 'device%'), 'one open twice must give three rows with count 2';
  ASSERT (SELECT array_agg(count) FROM public.usage_counts WHERE event = 'tv_open') = '{1}', 'a repeated event counts once';
  ASSERT (SELECT array_agg(app_version || ':' || count) FROM public.usage_counts WHERE event = 'qr_open') = '{other:3}', 'odd versions must become other';
  ASSERT (SELECT count(*) FROM public.usage_counts) = 5, 'unknown events, platforms and empty lists must store nothing';
END $$;

-- A signed-in player can count, but not read.
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000a5b01');
SET LOCAL ROLE authenticated;
SELECT public.track_usage('{play_click}', 'web', '1.21.0');
DO $$ BEGIN
  ASSERT pg_temp.error('SELECT * FROM public.usage_counts') LIKE 'permission denied%', 'a player can read the counts';
  ASSERT pg_temp.error($q$INSERT INTO public.usage_counts (day, event, platform, app_version) VALUES (now(), 'x', 'web', 'x')$q$) LIKE 'permission denied%', 'a player can insert directly';
  ASSERT pg_temp.error('SELECT public.get_usage_stats(30)') = 'not_authorized', 'a player can call the report';
END $$;
RESET ROLE;

-- Row cap: one row exists, 199 new versions fit, the other 31 go to "other".
DELETE FROM public.usage_counts;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SET LOCAL ROLE anon;
SELECT public.track_usage('{device_day}', 'android', '1.21.0');
SELECT count(public.track_usage('{device_day}', 'android', '2.0.' || n)) FROM generate_series(1, 230) n;
SELECT public.track_usage('{device_day}', 'android', '1.21.0');
SELECT public.track_usage('{export}', 'web', '1.21.0');
RESET ROLE;
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM public.usage_counts WHERE app_version <> 'other') = 200, 'at most 200 versioned rows in a day';
  ASSERT (SELECT count(*) FROM public.usage_counts) = 202, 'only the other rows may go past the cap';
  ASSERT (SELECT count FROM public.usage_counts WHERE event = 'device_day' AND app_version = 'other') = 31, 'the rest must be counted as other';
  ASSERT (SELECT app_version FROM public.usage_counts WHERE event = 'export') = 'other', 'a new event past the cap goes to other';
  ASSERT (SELECT count FROM public.usage_counts WHERE app_version = '1.21.0') = 2, 'an existing row must keep growing';
END $$;

-- An admin with nothing counted yet.
DELETE FROM public.usage_counts;
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000a5ad1');
SET LOCAL ROLE authenticated;
DO $$
DECLARE s jsonb := public.get_usage_stats(7);
BEGIN
  ASSERT pg_temp.error('SELECT public.get_usage_stats(14)') = 'invalid_days', '14 days must be refused';
  ASSERT pg_temp.error('SELECT public.get_usage_stats(NULL)') = 'invalid_days', 'NULL days must be refused';
  ASSERT s -> 'counting_since' = 'null', 'counting_since must be null';
  ASSERT s -> 'versions' = '[]', 'versions must be empty';
  ASSERT s -> 'features' -> 'play_click' = '0', 'play_click must be 0';
  ASSERT s -> 'new_app_devices' = '0', 'new_app_devices must be 0';
  ASSERT s -> 'this_month' = '{"android":0,"web":0}' AND s -> 'last_month' = '{"android":0,"web":0}', 'months must be 0';
  ASSERT (SELECT bool_and(d -> 'android' = '0' AND d -> 'web' = '0') FROM jsonb_array_elements(s -> 'days') d), 'empty days must be 0';
  FOR n IN 1..3 LOOP
    s := public.get_usage_stats((ARRAY[7, 30, 90])[n]);
    ASSERT jsonb_array_length(s -> 'days') = (ARRAY[7, 30, 90])[n], 'one entry per day';
    ASSERT (s -> 'days' -> -1 ->> 'day')::date = pg_temp.today(), 'the last day must be today';
    ASSERT (s -> 'days' -> 0 ->> 'day')::date = pg_temp.today() - (ARRAY[6, 29, 89])[n], 'oldest day first';
  END LOOP;
END $$;
RESET ROLE;

-- Counted numbers.
INSERT INTO public.usage_counts (day, event, platform, app_version, count)
SELECT d, e, p, v, c FROM (VALUES
  (pg_temp.today() - 7, 'device_day', 'android', '9.9.9', 50),
  (pg_temp.today() - 6, 'device_day', 'android', '1.0.0', 2),
  (pg_temp.today(),     'device_day', 'android', '1.1.0', 3),
  (pg_temp.today(),     'device_day', 'web',     '1.1.0', 4),
  (pg_temp.today(),     'device_new', 'android', '1.1.0', 2),
  (pg_temp.today(),     'device_new', 'web',     '1.1.0', 9),
  (pg_temp.today(),     'play_click', 'web',     '1.1.0', 6),
  (date_trunc('month', pg_temp.today()::timestamp)::date, 'device_month', 'android', '1.1.0', 3),
  (date_trunc('month', pg_temp.today()::timestamp)::date, 'device_month', 'web', '1.1.0', 4),
  (date_trunc('month', pg_temp.today()::timestamp)::date - 1, 'device_month', 'android', '1.1.0', 5),
  (date_trunc('month', pg_temp.today()::timestamp - interval '1 month')::date, 'device_month', 'web', '1.1.0', 6),
  (date_trunc('month', pg_temp.today()::timestamp - interval '1 month')::date - 1, 'device_month', 'web', '1.1.0', 100)
) AS x(d, e, p, v, c);

DO $$
DECLARE
  week  jsonb := public.get_usage_stats(7);
  month jsonb := public.get_usage_stats(30);
BEGIN
  ASSERT week -> 'days' -> 0 -> 'android' = '2' AND week -> 'days' -> -1 = jsonb_build_object('day', pg_temp.today(), 'android', 3, 'web', 4), 'wrong daily numbers';
  ASSERT (SELECT sum((d ->> 'android')::int) FROM jsonb_array_elements(week -> 'days') d) = 5, '7 days ago is outside 7 days';
  ASSERT (SELECT sum((d ->> 'android')::int) FROM jsonb_array_elements(month -> 'days') d) = 55, '7 days ago is inside 30 days';
  ASSERT week -> 'versions' = '[{"version":"1.1.0","count":3},{"version":"1.0.0","count":2}]', 'wrong versions for 7 days';
  ASSERT month -> 'versions' -> 0 = '{"version":"9.9.9","count":50}', 'versions must be largest first';
  ASSERT week -> 'this_month' = '{"android":3,"web":4}', 'wrong this month';
  ASSERT week -> 'last_month' = '{"android":5,"web":6}', 'wrong last month';
  ASSERT week -> 'new_app_devices' = '2', 'only Android counts as a new app device';
  ASSERT week -> 'features' -> 'play_click' = '6', 'wrong play_click';
  ASSERT (week ->> 'counting_since')::date = (SELECT min(day) FROM public.usage_counts), 'wrong counting_since';
END $$;

-- Versions: exactly 7 keep their rows, more are folded into one 'other' at the end.
DELETE FROM public.usage_counts WHERE event = 'device_day';
INSERT INTO public.usage_counts (day, event, platform, app_version, count)
SELECT pg_temp.today(), 'device_day', 'android', '3.0.' || n, n FROM generate_series(1, 7) n;
DO $$
DECLARE v jsonb := public.get_usage_stats(7) -> 'versions';
BEGIN
  ASSERT jsonb_array_length(v) = 7, '7 versions must give 7 rows';
  ASSERT NOT v @> '[{"version":"other"}]', '7 versions need no other row';
END $$;
INSERT INTO public.usage_counts (day, event, platform, app_version, count)
SELECT pg_temp.today(), 'device_day', 'android', '3.0.' || n, n FROM generate_series(8, 10) n
UNION ALL SELECT pg_temp.today(), 'device_day', 'android', 'other', 100;
DO $$
DECLARE v jsonb := public.get_usage_stats(7) -> 'versions';
BEGIN
  ASSERT jsonb_array_length(v) = 8, 'at most 8 versions';
  ASSERT v -> -1 = '{"version":"other","count":106}', 'other must be last and hold the rest';
  ASSERT v -> 0 = '{"version":"3.0.10","count":10}' AND v -> 6 = '{"version":"3.0.4","count":4}', 'a stored other must not take one of the 7 places';
  ASSERT (SELECT sum((e ->> 'count')::int) FROM jsonb_array_elements(v) e) = 155, 'the rows must add up to the total';
END $$;

-- Numbers already in the database: compare before and after, staging has its own data.
CREATE TEMP TABLE before AS SELECT public.get_usage_stats(7) AS s;

INSERT INTO auth.users (id, email, raw_app_meta_data, raw_user_meta_data, created_at) VALUES
  ('00000000-0000-0000-0000-0000000a5e01', 'n@usage.test', '{}', '{}', now());

-- The player: refreshed now although the row is old. The admin: never refreshed.
INSERT INTO auth.sessions (id, user_id, updated_at, refreshed_at) VALUES
  (gen_random_uuid(), '00000000-0000-0000-0000-0000000a5b01', now() - interval '40 days', now() AT TIME ZONE 'UTC');
DO $$ BEGIN
  ASSERT (public.get_usage_stats(7) ->> 'active_accounts')::int = (SELECT (s ->> 'active_accounts')::int + 1 FROM before), 'a refreshed session is an active account';
END $$;
INSERT INTO auth.sessions (id, user_id, updated_at, refreshed_at) VALUES
  (gen_random_uuid(), '00000000-0000-0000-0000-0000000a5b01', now(), NULL);
DO $$ BEGIN
  ASSERT (public.get_usage_stats(7) ->> 'active_accounts')::int = (SELECT (s ->> 'active_accounts')::int + 1 FROM before), 'two sessions of one user count once';
END $$;
INSERT INTO auth.sessions (id, user_id, updated_at, refreshed_at) VALUES
  (gen_random_uuid(), '00000000-0000-0000-0000-0000000a5ad1', now(), NULL);
-- One hour before the period starts; a server time zone behind UTC must not pull it in.
INSERT INTO auth.sessions (id, user_id, updated_at, refreshed_at) VALUES
  (gen_random_uuid(), '00000000-0000-0000-0000-0000000a5c01', now() - interval '40 days',
   ((pg_temp.today() - 6)::timestamp AT TIME ZONE 'Europe/Bratislava' - interval '1 hour') AT TIME ZONE 'UTC');
SET LOCAL TimeZone = 'Pacific/Pago_Pago';
DO $$ BEGIN
  ASSERT (public.get_usage_stats(7) ->> 'active_accounts')::int = (SELECT (s ->> 'active_accounts')::int + 2 FROM before), 'wrong active accounts';
END $$;
SET LOCAL TimeZone = 'UTC';

INSERT INTO public.manager_subscriptions (user_id, hidden_from_overview) VALUES
  ('00000000-0000-0000-0000-0000000a5d01', true);
INSERT INTO public.leagues (id, name, created_by) VALUES
  ('00000000-0000-0000-0000-0000000a51a1', 'hidden league', '00000000-0000-0000-0000-0000000a5d01');
-- Normal, deleted, hidden manager's own, and one inside a hidden manager's league.
INSERT INTO public.tournaments (id, name, user_id, deleted, league_id) VALUES
  ('00000000-0000-0000-0000-0000000a5001', 'normal',  '00000000-0000-0000-0000-0000000a5c01', false, NULL),
  ('00000000-0000-0000-0000-0000000a5002', 'deleted', '00000000-0000-0000-0000-0000000a5c01', true,  NULL),
  ('00000000-0000-0000-0000-0000000a5003', 'hidden',  '00000000-0000-0000-0000-0000000a5d01', false, NULL),
  ('00000000-0000-0000-0000-0000000a5004', 'league',  '00000000-0000-0000-0000-0000000a5c01', false, '00000000-0000-0000-0000-0000000a51a1');
INSERT INTO public.matches (tournament_id, status, completed_at)
SELECT ('00000000-0000-0000-0000-0000000a500' || n)::uuid, 'completed', now() FROM generate_series(1, 4) n;
INSERT INTO public.matches (tournament_id, status, completed_at) VALUES
  ('00000000-0000-0000-0000-0000000a5001', 'pending', now()),
  ('00000000-0000-0000-0000-0000000a5001', 'completed', now() - interval '8 days');
INSERT INTO public.practice_sessions (user_id, client_id, game, finished_at) VALUES
  ('00000000-0000-0000-0000-0000000a5b01', 'usage-test', 'x01', now()),
  ('00000000-0000-0000-0000-0000000a5b01', 'usage-test-old', 'cricket', now() - interval '8 days');
INSERT INTO public.assistant_usage (user_id, day, questions) VALUES
  ('00000000-0000-0000-0000-0000000a5b01', pg_temp.today(), 3);

DO $$
DECLARE
  old jsonb := (SELECT s FROM before);
  new jsonb := public.get_usage_stats(7);
  added constant jsonb := '{"matches":1,"tournaments":1,"practice":1,"assistant":3}';
  k text;
BEGIN
  ASSERT (new ->> 'new_accounts')::int = (old ->> 'new_accounts')::int + 1, 'wrong new accounts';
  ASSERT (new -> 'practice_games') - 'x01' = (old -> 'practice_games') - 'x01', 'a game outside the period was counted';
  ASSERT (new -> 'practice_games' ->> 'x01')::int = COALESCE((old -> 'practice_games' ->> 'x01')::int, 0) + 1, 'wrong practice games';
  ASSERT (SELECT sum(value::int) FROM jsonb_each_text(new -> 'practice_games')) = (new -> 'features' ->> 'practice')::int, 'the games must add up to the total';
  FOR k IN SELECT jsonb_object_keys(added) LOOP
    ASSERT (new -> 'features' ->> k)::int = (old -> 'features' ->> k)::int + (added ->> k)::int,
      format('%s: %s before, %s after', k, old -> 'features' ->> k, new -> 'features' ->> k);
  END LOOP;
END $$;

SELECT 'ALL ASSERTS PASSED' AS result;
ROLLBACK;
