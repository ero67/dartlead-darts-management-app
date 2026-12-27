-- Checks for 20261214120000_league_finals_controls.sql. Run by hand on STAGING
-- (SQL editor or MCP execute_sql). Everything is rolled back.
BEGIN;

INSERT INTO public.leagues (id, name, created_by)
VALUES ('00000000-0000-4000-8000-00000000ac01', 'finals controls check', (SELECT id FROM auth.users ORDER BY created_at LIMIT 1));
INSERT INTO public.players (id, name) VALUES
  ('00000000-0000-4000-8000-00000000bd01', 'zz Ctl P1'),
  ('00000000-0000-4000-8000-00000000bd02', 'zz Ctl P2');
INSERT INTO public.tournaments (id, name, league_id, status, league_final) VALUES
  ('00000000-0000-4000-8000-00000000ce01', 'round', '00000000-0000-4000-8000-00000000ac01', 'completed', NULL),
  ('00000000-0000-4000-8000-00000000ce02', 'main',  '00000000-0000-4000-8000-00000000ac01', 'completed', 'main'),
  ('00000000-0000-4000-8000-00000000ce03', 'b',     '00000000-0000-4000-8000-00000000ac01', 'completed', 'b');
INSERT INTO public.league_tournament_results (league_id, tournament_id, player_id, placement, points_awarded) VALUES
  ('00000000-0000-4000-8000-00000000ac01', '00000000-0000-4000-8000-00000000ce01', '00000000-0000-4000-8000-00000000bd01', 1, 10),
  ('00000000-0000-4000-8000-00000000ac01', '00000000-0000-4000-8000-00000000ce02', '00000000-0000-4000-8000-00000000bd02', 1, 50),
  ('00000000-0000-4000-8000-00000000ac01', '00000000-0000-4000-8000-00000000ce03', '00000000-0000-4000-8000-00000000bd01', 1, 20);
SELECT public.rebuild_league_leaderboard('00000000-0000-4000-8000-00000000ac01');

-- A: by default Finals carry no points and stay out of the table.
DO $$ BEGIN
  ASSERT (SELECT sum(points_awarded) FROM public.league_tournament_results
          WHERE tournament_id IN ('00000000-0000-4000-8000-00000000ce02', '00000000-0000-4000-8000-00000000ce03')) = 0,
    'A: Finals should store 0 points';
  ASSERT NOT EXISTS (SELECT 1 FROM public.league_leaderboard WHERE league_id = '00000000-0000-4000-8000-00000000ac01'
                     AND player_id = '00000000-0000-4000-8000-00000000bd02'), 'A: P2 (Finals only) should not be in the table';
END $$;

-- B: finalsCountInTable = true, results re-upserted (as Recalculate does): the
-- main Finals counts, the B Final still does not.
UPDATE public.leagues SET scoring_rules = '{"finalsCountInTable": true}' WHERE id = '00000000-0000-4000-8000-00000000ac01';
UPDATE public.league_tournament_results SET points_awarded = 50 WHERE tournament_id = '00000000-0000-4000-8000-00000000ce02';
UPDATE public.league_tournament_results SET points_awarded = 20 WHERE tournament_id = '00000000-0000-4000-8000-00000000ce03';
SELECT public.rebuild_league_leaderboard('00000000-0000-4000-8000-00000000ac01');
DO $$ BEGIN
  ASSERT (SELECT points_awarded FROM public.league_tournament_results WHERE tournament_id = '00000000-0000-4000-8000-00000000ce02') = 50,
    'B: main Finals should keep its points';
  ASSERT (SELECT points_awarded FROM public.league_tournament_results WHERE tournament_id = '00000000-0000-4000-8000-00000000ce03') = 0,
    'B: B Final should still store 0';
  ASSERT (SELECT total_points FROM public.league_leaderboard WHERE league_id = '00000000-0000-4000-8000-00000000ac01'
          AND player_id = '00000000-0000-4000-8000-00000000bd02') = 50, 'B: P2 should have 50 table points';
  ASSERT (SELECT total_points FROM public.league_leaderboard WHERE league_id = '00000000-0000-4000-8000-00000000ac01'
          AND player_id = '00000000-0000-4000-8000-00000000bd01') = 10, 'B: P1 should have only the round''s 10';
END $$;
UPDATE public.leagues SET scoring_rules = '{}' WHERE id = '00000000-0000-4000-8000-00000000ac01';

-- C: set_league_final as the league's manager.
SELECT set_config('request.jwt.claims',
  json_build_object('sub', (SELECT created_by FROM public.leagues WHERE id = '00000000-0000-4000-8000-00000000ac01'))::text, true);
DO $$
DECLARE res jsonb;
BEGIN
  res := public.set_league_final('00000000-0000-4000-8000-00000000ce01', 'main');
  ASSERT res->>'error' = 'already_exists', format('C: a second main Finals should be refused: %s', res);
  res := public.set_league_final('00000000-0000-4000-8000-00000000ce01', 'x');
  ASSERT res->>'error' = 'bad_kind', format('C: bad kind should be refused: %s', res);
  res := public.set_league_final('00000000-0000-4000-8000-00000000ce02', NULL);
  ASSERT (res->>'success')::boolean, format('C: unmarking should work: %s', res);
  res := public.set_league_final('00000000-0000-4000-8000-00000000ce01', 'main');
  ASSERT (res->>'success')::boolean, format('C: marking the round as main should now work: %s', res);
  ASSERT (SELECT league_final FROM public.tournaments WHERE id = '00000000-0000-4000-8000-00000000ce01') = 'main', 'C: round should be main';
END $$;

-- D: an unplayed Finals ends with the season, so the next season can have one.
INSERT INTO public.tournaments (id, name, league_id, status, league_final) VALUES
  ('00000000-0000-4000-8000-00000000ce04', 'next round', '00000000-0000-4000-8000-00000000ac01', 'open_for_registration', NULL);
UPDATE public.tournaments SET status = 'open_for_registration' WHERE id = '00000000-0000-4000-8000-00000000ce03';
DO $$
DECLARE res jsonb;
BEGIN
  res := public.end_league_season('00000000-0000-4000-8000-00000000ac01', 'S1');
  ASSERT (res->>'success')::boolean, format('D: end_league_season failed: %s', res);
  ASSERT (SELECT season_id FROM public.tournaments WHERE id = '00000000-0000-4000-8000-00000000ce03') = (res->>'season_id')::uuid,
    'D: the unplayed B Final should move into the ended season';
  ASSERT (SELECT season_id FROM public.tournaments WHERE id = '00000000-0000-4000-8000-00000000ce04') IS NULL,
    'D: a normal round open for registration should stay for the next season';
  INSERT INTO public.tournaments (name, league_id, status, league_final)
  VALUES ('next b', '00000000-0000-4000-8000-00000000ac01', 'open_for_registration', 'b');
END $$;

SELECT 'league_finals_controls_check: all assertions passed' AS result;
ROLLBACK;
