-- Checks for 20261213120000_league_tiebreakers.sql. Run by hand on STAGING
-- (SQL editor or MCP execute_sql). Everything is rolled back.
-- The archived season table ranks a points tie by the league's tiebreakers.
BEGIN;

INSERT INTO public.leagues (id, name, created_by)
VALUES ('00000000-0000-4000-8000-00000000ab01', 'tiebreak check', (SELECT id FROM auth.users ORDER BY created_at LIMIT 1));
INSERT INTO public.players (id, name) VALUES
  ('00000000-0000-4000-8000-00000000bc01', 'zz Tie P1'),
  ('00000000-0000-4000-8000-00000000bc02', 'zz Tie P2');
INSERT INTO public.tournaments (id, name, league_id, status) VALUES
  ('00000000-0000-4000-8000-00000000cd01', 'round 1', '00000000-0000-4000-8000-00000000ab01', 'completed'),
  ('00000000-0000-4000-8000-00000000cd02', 'round 2', '00000000-0000-4000-8000-00000000ab01', 'completed');

-- Both on 10 points. P1: one appearance, legs +2. P2: two appearances, legs -2.
INSERT INTO public.league_tournament_results (league_id, tournament_id, player_id, placement, points_awarded) VALUES
  ('00000000-0000-4000-8000-00000000ab01', '00000000-0000-4000-8000-00000000cd01', '00000000-0000-4000-8000-00000000bc01', 1, 10),
  ('00000000-0000-4000-8000-00000000ab01', '00000000-0000-4000-8000-00000000cd01', '00000000-0000-4000-8000-00000000bc02', 2, 5),
  ('00000000-0000-4000-8000-00000000ab01', '00000000-0000-4000-8000-00000000cd02', '00000000-0000-4000-8000-00000000bc02', 2, 5);
INSERT INTO public.matches (tournament_id, status, player1_id, player2_id, player1_legs, player2_legs) VALUES
  ('00000000-0000-4000-8000-00000000cd01', 'completed', '00000000-0000-4000-8000-00000000bc01', '00000000-0000-4000-8000-00000000bc02', 3, 1);

SELECT set_config('request.jwt.claims',
  json_build_object('sub', (SELECT created_by FROM public.leagues WHERE id = '00000000-0000-4000-8000-00000000ab01'))::text, true);

-- A: no setting = leg difference first: P1 leads.
SAVEPOINT a;
DO $$
DECLARE res jsonb; st jsonb;
BEGIN
  res := public.end_league_season('00000000-0000-4000-8000-00000000ab01', 'S');
  ASSERT (res->>'success')::boolean, format('A: end_league_season failed: %s', res);
  SELECT standings INTO st FROM public.league_seasons WHERE id = (res->>'season_id')::uuid;
  ASSERT (st->0->>'points')::int = 10 AND (st->1->>'points')::int = 10, format('A: both should have 10 points: %s', st);
  ASSERT st->0->>'name' = 'zz Tie P1', format('A: default order should put P1 first: %s', st);
END $$;
ROLLBACK TO SAVEPOINT a;

-- B: appearances first: P2 leads.
UPDATE public.leagues SET scoring_rules = '{"tiebreakers": ["appearances", "legDifference"]}'
WHERE id = '00000000-0000-4000-8000-00000000ab01';
DO $$
DECLARE res jsonb; st jsonb;
BEGIN
  res := public.end_league_season('00000000-0000-4000-8000-00000000ab01', 'S');
  ASSERT (res->>'success')::boolean, format('B: end_league_season failed: %s', res);
  SELECT standings INTO st FROM public.league_seasons WHERE id = (res->>'season_id')::uuid;
  ASSERT st->0->>'name' = 'zz Tie P2', format('B: appearances should put P2 first: %s', st);
  ASSERT (st->0->>'rank')::int = 1 AND (st->1->>'rank')::int = 2, format('B: ranks should be 1, 2: %s', st);
END $$;

SELECT 'league_tiebreakers_check: all assertions passed' AS result;
ROLLBACK;
