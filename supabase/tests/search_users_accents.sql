-- Self-check for 20261230130000_search_users_accents.sql. One transaction, rolled
-- back, so it leaves no data behind. Expect the last line: ALL ASSERTS PASSED

BEGIN;

INSERT INTO auth.users (id, email, raw_app_meta_data, raw_user_meta_data) VALUES
  ('00000000-0000-0000-0000-0000000000a1', 'manager@accents.test', '{"role":"manager"}', '{"full_name":"Qľubomír Šťastný"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'plain@accents.test', '{}', '{"full_name":"Qpeter Dienes"}');
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

DO $$ BEGIN
  ASSERT (SELECT email FROM public.search_users('qlubomir stastny')) = 'manager@accents.test', 'plain term misses accented name';
  ASSERT (SELECT email FROM public.search_users('QPÉTER DIENEŠ')) = 'plain@accents.test', 'accented term misses plain name';
  ASSERT (SELECT email FROM public.search_users('plain@accents')) = 'plain@accents.test', 'email search broken';
  ASSERT (SELECT count(*) FROM public.search_users('test qpeter')) = 0, 'term matched across two fields';
  ASSERT (SELECT count(*) FROM public.search_users('')) = 0, 'empty search lists users';
  ASSERT (SELECT count(*) FROM public.search_users('%%%')) = 0, 'wildcard search lists users';
  ASSERT (SELECT role FROM public.search_users('plain@accents')) IS NULL, 'role leaked to manager';
END $$;
RESET ROLE;

SELECT 'ALL ASSERTS PASSED';
ROLLBACK;
