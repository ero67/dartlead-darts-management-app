-- Checks for 20261230120000_womens_final.sql. Run by hand on STAGING
-- (SQL editor or MCP execute_sql). Everything is rolled back.
BEGIN;

SELECT set_config('request.jwt.claims', json_build_object('sub',
  (SELECT id FROM auth.users WHERE raw_app_meta_data->>'role' = 'admin' ORDER BY created_at LIMIT 1))::text, true);

INSERT INTO public.leagues (id, name, created_by, scoring_rules)
VALUES ('00000000-0000-4000-8000-00000000ad01', 'womens final check', (SELECT auth.uid()), '{"finalsCountInTable": true}');
INSERT INTO public.players (id, name) VALUES
  ('00000000-0000-4000-8000-00000000be01', 'zz Wf P1'),
  ('00000000-0000-4000-8000-00000000be02', 'zz Wf P2'),
  ('00000000-0000-4000-8000-00000000be03', 'zz Wf P2 other spelling');
INSERT INTO public.tournaments (id, name, league_id, status) VALUES
  ('00000000-0000-4000-8000-00000000cf01', 'round', '00000000-0000-4000-8000-00000000ad01', 'completed'),
  ('00000000-0000-4000-8000-00000000cf02', 'women', '00000000-0000-4000-8000-00000000ad01', 'completed');

DO $$
DECLARE res jsonb;
BEGIN
  -- A: a round can be marked as the Women's Final, one per season.
  res := public.set_league_final('00000000-0000-4000-8000-00000000cf02', 'women');
  ASSERT (res->>'success')::boolean, format('A: marking should work: %s', res);
  res := public.set_league_final('00000000-0000-4000-8000-00000000cf01', 'women');
  ASSERT res->>'error' = 'already_exists', format('A: a second one should be refused: %s', res);

  -- B: it never counts in the table, even when the Finals Night does.
  INSERT INTO public.league_tournament_results (league_id, tournament_id, player_id, placement, points_awarded) VALUES
    ('00000000-0000-4000-8000-00000000ad01', '00000000-0000-4000-8000-00000000cf01', '00000000-0000-4000-8000-00000000be01', 1, 10),
    ('00000000-0000-4000-8000-00000000ad01', '00000000-0000-4000-8000-00000000cf02', '00000000-0000-4000-8000-00000000be03', 1, 7),
    ('00000000-0000-4000-8000-00000000ad01', '00000000-0000-4000-8000-00000000cf02', '00000000-0000-4000-8000-00000000be01', 2, 6);
  PERFORM public.rebuild_league_leaderboard('00000000-0000-4000-8000-00000000ad01');
  ASSERT (SELECT jsonb_agg(jsonb_build_array(player_id, total_points, tournaments_played)) FROM public.league_leaderboard
          WHERE league_id = '00000000-0000-4000-8000-00000000ad01')
         = '[["00000000-0000-4000-8000-00000000be01", 10, 1]]', 'B: only the normal round should count';

  -- C: ending the season saves its podium.
  res := public.end_league_season('00000000-0000-4000-8000-00000000ad01', 'S1');
  ASSERT (res->>'success')::boolean, format('C: end_league_season failed: %s', res);
  ASSERT (SELECT w_podium->0->>'player_id' FROM public.league_seasons WHERE id = (res->>'season_id')::uuid)
         = '00000000-0000-4000-8000-00000000be03', 'C: w_podium should start with the winner';
  ASSERT (SELECT podium IS NULL AND b_podium IS NULL FROM public.league_seasons WHERE id = (res->>'season_id')::uuid),
    'C: the other podiums should stay empty';

  -- D: merging players moves the podium too, and leaves empty podiums NULL.
  PERFORM public.merge_players('00000000-0000-4000-8000-00000000be03', '00000000-0000-4000-8000-00000000be02');
  ASSERT (SELECT w_podium->0->>'player_id' FROM public.league_seasons WHERE id = (res->>'season_id')::uuid)
         = '00000000-0000-4000-8000-00000000be02', 'D: the podium should point at the kept player';
  ASSERT (SELECT podium IS NULL FROM public.league_seasons WHERE id = (res->>'season_id')::uuid), 'D: an empty podium should stay NULL';
END $$;

SELECT 'womens_final_check: all assertions passed' AS result;
ROLLBACK;
