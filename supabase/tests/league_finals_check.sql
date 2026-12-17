-- Checks for 20261211120000_league_finals.sql. Run by hand on STAGING
-- (SQL editor or MCP execute_sql). Everything is rolled back.
-- A Finals (main) and a B Final never reach the table, store 0 points,
-- exist once per kind per current season, and fill the season podiums.
BEGIN;

-- League L (owned by any existing user), players P1..P5.
INSERT INTO public.leagues (id, name, created_by)
VALUES ('00000000-0000-4000-8000-00000000aa01', 'finals check', (SELECT id FROM auth.users ORDER BY created_at LIMIT 1));

INSERT INTO public.players (id, name) VALUES
  ('00000000-0000-4000-8000-00000000bb01', 'zz Check P1'),
  ('00000000-0000-4000-8000-00000000bb02', 'zz Check P2'),
  ('00000000-0000-4000-8000-00000000bb03', 'zz Check P3'),
  ('00000000-0000-4000-8000-00000000bb04', 'zz Check P4'),
  ('00000000-0000-4000-8000-00000000bb05', 'zz Check P5');

-- R = normal round, M = main Finals, B = B Final (all completed).
INSERT INTO public.tournaments (id, name, league_id, status, league_final) VALUES
  ('00000000-0000-4000-8000-00000000cc01', 'round', '00000000-0000-4000-8000-00000000aa01', 'completed', NULL),
  ('00000000-0000-4000-8000-00000000cc02', 'main',  '00000000-0000-4000-8000-00000000aa01', 'completed', 'main'),
  ('00000000-0000-4000-8000-00000000cc03', 'b',     '00000000-0000-4000-8000-00000000aa01', 'completed', 'b');

INSERT INTO public.league_tournament_results (league_id, tournament_id, player_id, placement, points_awarded) VALUES
  ('00000000-0000-4000-8000-00000000aa01', '00000000-0000-4000-8000-00000000cc01', '00000000-0000-4000-8000-00000000bb01', 1, 10),
  ('00000000-0000-4000-8000-00000000aa01', '00000000-0000-4000-8000-00000000cc01', '00000000-0000-4000-8000-00000000bb02', 2, 7),
  ('00000000-0000-4000-8000-00000000aa01', '00000000-0000-4000-8000-00000000cc01', '00000000-0000-4000-8000-00000000bb03', 3, 5),
  ('00000000-0000-4000-8000-00000000aa01', '00000000-0000-4000-8000-00000000cc01', '00000000-0000-4000-8000-00000000bb04', 3, 5),
  -- main Finals: no bronze match, so a shared 3rd
  ('00000000-0000-4000-8000-00000000aa01', '00000000-0000-4000-8000-00000000cc02', '00000000-0000-4000-8000-00000000bb02', 1, 50),
  ('00000000-0000-4000-8000-00000000aa01', '00000000-0000-4000-8000-00000000cc02', '00000000-0000-4000-8000-00000000bb01', 2, 40),
  ('00000000-0000-4000-8000-00000000aa01', '00000000-0000-4000-8000-00000000cc02', '00000000-0000-4000-8000-00000000bb03', 3, 30),
  ('00000000-0000-4000-8000-00000000aa01', '00000000-0000-4000-8000-00000000cc02', '00000000-0000-4000-8000-00000000bb04', 3, 30),
  ('00000000-0000-4000-8000-00000000aa01', '00000000-0000-4000-8000-00000000cc03', '00000000-0000-4000-8000-00000000bb05', 1, 20),
  ('00000000-0000-4000-8000-00000000aa01', '00000000-0000-4000-8000-00000000cc03', '00000000-0000-4000-8000-00000000bb04', 2, 15);

-- Legs: 3-1 in the round counts, 3-0 in the main Finals must not.
INSERT INTO public.matches (tournament_id, status, player1_id, player2_id, player1_legs, player2_legs) VALUES
  ('00000000-0000-4000-8000-00000000cc01', 'completed', '00000000-0000-4000-8000-00000000bb01', '00000000-0000-4000-8000-00000000bb02', 3, 1),
  ('00000000-0000-4000-8000-00000000cc02', 'completed', '00000000-0000-4000-8000-00000000bb02', '00000000-0000-4000-8000-00000000bb01', 3, 0);

SELECT public.rebuild_league_leaderboard('00000000-0000-4000-8000-00000000aa01');

-- A + B: table = the normal round only; Finals results stored with 0 points.
DO $$
DECLARE r record;
BEGIN
  SELECT total_points, tournaments_played, legs_won, legs_lost INTO r
  FROM public.league_leaderboard
  WHERE league_id = '00000000-0000-4000-8000-00000000aa01' AND player_id = '00000000-0000-4000-8000-00000000bb01';
  ASSERT r.total_points = 10 AND r.tournaments_played = 1 AND r.legs_won = 3 AND r.legs_lost = 1,
    format('A: P1 should be 10 pts, 1 played, 3-1 legs, got %s', r);
  ASSERT NOT EXISTS (SELECT 1 FROM public.league_leaderboard
                     WHERE league_id = '00000000-0000-4000-8000-00000000aa01'
                       AND player_id = '00000000-0000-4000-8000-00000000bb05'),
    'A: P5 played only the B Final and must not be on the table';
  ASSERT (SELECT SUM(points_awarded) FROM public.league_tournament_results
          WHERE tournament_id IN ('00000000-0000-4000-8000-00000000cc02', '00000000-0000-4000-8000-00000000cc03')) = 0,
    'B: Finals results must be stored with 0 points';
END $$;

-- B (update path, as Recalculate / old apps do it)
INSERT INTO public.league_tournament_results (league_id, tournament_id, player_id, placement, points_awarded)
VALUES ('00000000-0000-4000-8000-00000000aa01', '00000000-0000-4000-8000-00000000cc02', '00000000-0000-4000-8000-00000000bb02', 1, 9)
ON CONFLICT (league_id, tournament_id, player_id) DO UPDATE SET points_awarded = EXCLUDED.points_awarded;
DO $$ BEGIN
  ASSERT (SELECT points_awarded FROM public.league_tournament_results
          WHERE tournament_id = '00000000-0000-4000-8000-00000000cc02'
            AND player_id = '00000000-0000-4000-8000-00000000bb02') = 0,
    'B: upsert into a Finals must still store 0';
END $$;

-- C: a second current-season Finals of the same kind fails; the other kind is separate.
DO $$ BEGIN
  BEGIN
    INSERT INTO public.tournaments (name, league_id, status, league_final)
    VALUES ('main 2', '00000000-0000-4000-8000-00000000aa01', 'active', 'main');
    ASSERT false, 'C: second main Finals should violate the unique index';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.tournaments (name, league_id, status, league_final)
    VALUES ('bad', '00000000-0000-4000-8000-00000000aa01', 'active', 'c');
    ASSERT false, 'C: unknown league_final value should violate the check';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END $$;

-- D: after deleting the main Finals a new one can be created (then removed again).
UPDATE public.tournaments SET deleted = true WHERE id = '00000000-0000-4000-8000-00000000cc02';
INSERT INTO public.tournaments (id, name, league_id, status, league_final)
VALUES ('00000000-0000-4000-8000-00000000cc04', 'main again', '00000000-0000-4000-8000-00000000aa01', 'active', 'main');
DELETE FROM public.tournaments WHERE id = '00000000-0000-4000-8000-00000000cc04';
UPDATE public.tournaments SET deleted = false WHERE id = '00000000-0000-4000-8000-00000000cc02';

-- E: ending the season stores both podiums and moves the Finals into it.
SELECT set_config('request.jwt.claims',
  json_build_object('sub', (SELECT created_by FROM public.leagues WHERE id = '00000000-0000-4000-8000-00000000aa01'))::text, true);
DO $$
DECLARE res jsonb; s record;
BEGIN
  res := public.end_league_season('00000000-0000-4000-8000-00000000aa01', 'S1');
  ASSERT (res->>'success')::boolean, format('E: end_league_season failed: %s', res);
  SELECT * INTO s FROM public.league_seasons WHERE id = (res->>'season_id')::uuid;
  ASSERT jsonb_array_length(s.podium) = 4, format('E: podium should have 4 entries, got %s', s.podium);
  ASSERT (SELECT array_agg((e->>'rank')::int) FROM jsonb_array_elements(s.podium) e) = ARRAY[1,2,3,3],
    format('E: podium ranks should be 1,2,3,3, got %s', s.podium);
  ASSERT s.podium->0->>'player_id' = '00000000-0000-4000-8000-00000000bb02', 'E: main winner should be P2';
  ASSERT s.b_podium->0->>'player_id' = '00000000-0000-4000-8000-00000000bb05', 'E: B winner should be P5';
  ASSERT s.standings->0->>'player_id' = '00000000-0000-4000-8000-00000000bb01', 'E: table leader should still be P1';
  ASSERT (SELECT season_id FROM public.tournaments WHERE id = '00000000-0000-4000-8000-00000000cc02') = s.id,
    'E: the main Finals should move into the ended season';
END $$;

-- F: a season whose Finals is not completed ends with NULL podiums.
INSERT INTO public.tournaments (id, name, league_id, status, league_final) VALUES
  ('00000000-0000-4000-8000-00000000cc05', 'round 2', '00000000-0000-4000-8000-00000000aa01', 'completed', NULL),
  ('00000000-0000-4000-8000-00000000cc06', 'main 2',  '00000000-0000-4000-8000-00000000aa01', 'open', 'main');
DO $$
DECLARE res jsonb; s record;
BEGIN
  res := public.end_league_season('00000000-0000-4000-8000-00000000aa01', 'S2');
  ASSERT (res->>'success')::boolean, format('F: end_league_season failed: %s', res);
  SELECT * INTO s FROM public.league_seasons WHERE id = (res->>'season_id')::uuid;
  ASSERT s.podium IS NULL AND s.b_podium IS NULL, format('F: podiums should be NULL, got %s / %s', s.podium, s.b_podium);
END $$;

SELECT 'league_finals_check: all assertions passed' AS result;
ROLLBACK;
