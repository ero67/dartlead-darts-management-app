-- League Finals Night: a league in the "finals" format is decided by a closing
-- tournament of the top N (the main Finals); some leagues also play a B Final
-- for everyone else. Both are normal tournaments flagged with league_final.
--
--   tournaments.league_final  NULL = a normal round (what every older app
--                             writes); 'main' or 'b' = a closing tournament.
--                             At most one of each kind per league per current
--                             season (deleted ones don't count).
--   league_seasons.podium     main Finals places 1-4 [{rank, player_id, name}],
--   league_seasons.b_podium   B Final places 1-4; NULL when not completed.
--
-- Finals never touch the league table: the rebuild skips them and a trigger
-- stores their results with 0 points whoever writes them (the RPC, the app's
-- Recalculate, installed apps that know nothing about Finals).
--
-- Idempotent: safe to run twice.

-- ---------------------------------------------------------------------------
-- 1. Schema
-- ---------------------------------------------------------------------------
ALTER TABLE public.tournaments
  ADD COLUMN IF NOT EXISTS league_final text;

DO $$ BEGIN
  ALTER TABLE public.tournaments
    ADD CONSTRAINT tournaments_league_final_check CHECK (league_final IS NULL OR league_final IN ('main', 'b'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

COMMENT ON COLUMN public.tournaments.league_final IS 'NULL = normal league round; main / b = the league''s closing Finals Night / B Final (no league points).';

CREATE UNIQUE INDEX IF NOT EXISTS uniq_league_current_final
  ON public.tournaments (league_id, league_final)
  WHERE league_final IS NOT NULL AND season_id IS NULL AND NOT COALESCE(deleted, false);

ALTER TABLE public.league_seasons
  ADD COLUMN IF NOT EXISTS podium jsonb,
  ADD COLUMN IF NOT EXISTS b_podium jsonb;

-- ---------------------------------------------------------------------------
-- 2. Finals results never carry points.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.league_results_final_zero_points()
  RETURNS trigger
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = ''
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.tournaments t
             WHERE t.id = NEW.tournament_id AND t.league_final IS NOT NULL) THEN
    NEW.points_awarded := 0;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.league_results_final_zero_points() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS league_results_final_zero_points ON public.league_tournament_results;
CREATE TRIGGER league_results_final_zero_points
  BEFORE INSERT OR UPDATE ON public.league_tournament_results
  FOR EACH ROW EXECUTE FUNCTION public.league_results_final_zero_points();

-- ---------------------------------------------------------------------------
-- 3. Rebuild skips Finals (results, legs, ghost rows). Otherwise unchanged
-- from 20261027140000.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rebuild_league_leaderboard(l_id uuid)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = ''
AS $$
BEGIN
  WITH res AS (
    SELECT r.player_id, r.points_awarded, r.placement, t.created_at
    FROM public.league_tournament_results r
    JOIN public.tournaments t ON t.id = r.tournament_id
    WHERE r.league_id = l_id AND COALESCE(t.deleted, false) = false AND t.season_id IS NULL AND t.league_final IS NULL
  ),
  agg AS (
    SELECT player_id,
           SUM(COALESCE(points_awarded, 0))::int AS pts,
           COUNT(*)::int                         AS played,
           MIN(placement)                        AS best,
           MAX(placement)                        AS worst,
           AVG(placement)::numeric(5,2)          AS avgp,
           MAX(created_at)                       AS last_at
    FROM res GROUP BY player_id
  ),
  leg_rows AS (
    SELECT m.player1_id AS player_id, COALESCE(m.player1_legs, 0) AS won, COALESCE(m.player2_legs, 0) AS lost
    FROM public.matches m JOIN public.tournaments t ON t.id = m.tournament_id
    WHERE t.league_id = l_id AND t.status = 'completed' AND COALESCE(t.deleted, false) = false
      AND t.season_id IS NULL AND t.league_final IS NULL
      AND m.status = 'completed' AND m.player1_id IS NOT NULL
    UNION ALL
    SELECT m.player2_id, COALESCE(m.player2_legs, 0), COALESCE(m.player1_legs, 0)
    FROM public.matches m JOIN public.tournaments t ON t.id = m.tournament_id
    WHERE t.league_id = l_id AND t.status = 'completed' AND COALESCE(t.deleted, false) = false
      AND t.season_id IS NULL AND t.league_final IS NULL
      AND m.status = 'completed' AND m.player2_id IS NOT NULL
  ),
  legs AS (
    SELECT player_id, SUM(won)::int AS won, SUM(lost)::int AS lost FROM leg_rows GROUP BY player_id
  ),
  manual AS (
    SELECT player_id, COALESCE(manual_points, 0) AS manual_points
    FROM public.league_leaderboard WHERE league_id = l_id
  ),
  players AS (
    SELECT player_id FROM agg
    UNION
    SELECT player_id FROM manual WHERE manual_points > 0
  )
  INSERT INTO public.league_leaderboard
    (league_id, player_id, total_points, manual_points, tournaments_played,
     best_placement, worst_placement, avg_placement, last_tournament_at,
     legs_won, legs_lost, updated_at)
  SELECT l_id, pl.player_id,
         COALESCE(a.pts, 0) + COALESCE(mn.manual_points, 0),
         COALESCE(mn.manual_points, 0),
         COALESCE(a.played, 0),
         a.best, a.worst, a.avgp, a.last_at,
         COALESCE(lg.won, 0), COALESCE(lg.lost, 0), now()
  FROM players pl
  LEFT JOIN agg    a  ON a.player_id  = pl.player_id
  LEFT JOIN manual mn ON mn.player_id = pl.player_id
  LEFT JOIN legs   lg ON lg.player_id = pl.player_id
  ON CONFLICT (league_id, player_id) DO UPDATE
  SET total_points       = EXCLUDED.total_points,
      manual_points      = EXCLUDED.manual_points,
      tournaments_played = EXCLUDED.tournaments_played,
      best_placement     = EXCLUDED.best_placement,
      worst_placement    = EXCLUDED.worst_placement,
      avg_placement      = EXCLUDED.avg_placement,
      last_tournament_at = EXCLUDED.last_tournament_at,
      legs_won           = EXCLUDED.legs_won,
      legs_lost          = EXCLUDED.legs_lost,
      updated_at         = now();

  -- Ghost rows: no results in a live current-season tournament and no manual points.
  DELETE FROM public.league_leaderboard lb
  WHERE lb.league_id = l_id
    AND COALESCE(lb.manual_points, 0) = 0
    AND NOT EXISTS (
      SELECT 1
      FROM public.league_tournament_results r
      JOIN public.tournaments t ON t.id = r.tournament_id
      WHERE r.league_id = l_id AND r.player_id = lb.player_id
        AND COALESCE(t.deleted, false) = false AND t.season_id IS NULL AND t.league_final IS NULL
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.rebuild_league_leaderboard(uuid) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Ending a season also stores the Finals podiums. Otherwise unchanged from
-- 20261027140000.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.end_league_season(l_id uuid, ended_name text, next_name text DEFAULT NULL)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = ''
AS $$
DECLARE
  lrow RECORD;
  sid  uuid;
  nm   text := btrim(COALESCE(ended_name, ''));
  nx   text := NULLIF(btrim(COALESCE(next_name, '')), '');
  n    int;
BEGIN
  IF NOT public.can_manage_league(l_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;
  IF nm = '' OR char_length(nm) > 100 OR char_length(COALESCE(nx, '')) > 100 THEN
    RETURN jsonb_build_object('success', false, 'error', 'bad_name');
  END IF;

  -- Serialises concurrent rollovers (and double taps) of this league.
  SELECT l.id, l.created_at, l.season_started_at INTO lrow
  FROM public.leagues l
  WHERE l.id = l_id AND COALESCE(l.deleted, false) = false
  FOR UPDATE;
  IF lrow IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'league_not_found');
  END IF;

  -- A round still being played would otherwise score into the wrong season.
  IF EXISTS (SELECT 1 FROM public.tournaments t
             WHERE t.league_id = l_id AND t.season_id IS NULL AND COALESCE(t.deleted, false) = false
               AND t.status IN ('started', 'in_progress', 'active')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'round_in_progress');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tournaments t
                 WHERE t.league_id = l_id AND t.season_id IS NULL AND COALESCE(t.deleted, false) = false
                   AND t.status = 'completed') THEN
    RETURN jsonb_build_object('success', false, 'error', 'empty_season');
  END IF;

  -- Snapshot what the server says, not whatever the cache holds.
  PERFORM public.rebuild_league_leaderboard(l_id);

  INSERT INTO public.league_seasons (league_id, name, started_at, ended_by, standings)
  SELECT l_id, nm, COALESCE(lrow.season_started_at, lrow.created_at), (SELECT auth.uid()),
         COALESCE(jsonb_agg(jsonb_build_object(
           'rank', s.rank, 'player_id', s.player_id, 'name', s.name,
           'points', s.total_points, 'manual_points', s.manual_points,
           'played', s.tournaments_played, 'legs_won', s.legs_won, 'legs_lost', s.legs_lost,
           'best', s.best_placement, 'avg', s.avg_placement) ORDER BY s.rank), '[]'::jsonb)
  FROM (
    -- Same order as the app's leaderboard: points, leg difference, legs won.
    SELECT lb.*, p.name,
           row_number() OVER (ORDER BY COALESCE(lb.total_points, 0) DESC,
                                       COALESCE(lb.legs_won, 0) - COALESCE(lb.legs_lost, 0) DESC,
                                       COALESCE(lb.legs_won, 0) DESC, p.name) AS rank
    FROM public.league_leaderboard lb
    JOIN public.players p ON p.id = lb.player_id
    WHERE lb.league_id = l_id
  ) s
  RETURNING id INTO sid;

  -- Completed Finals decide places 1-4 (a shared 3rd without a bronze
  -- match). jsonb_agg over no rows is NULL: no Finals, no podium.
  WITH fin AS (
    SELECT t.league_final AS kind, r.placement, r.player_id, p.name
    FROM public.league_tournament_results r
    JOIN public.tournaments t ON t.id = r.tournament_id
    JOIN public.players p ON p.id = r.player_id
    WHERE t.league_id = l_id AND t.league_final IS NOT NULL AND t.season_id IS NULL
      AND t.status = 'completed' AND COALESCE(t.deleted, false) = false
      AND r.placement <= 4
  )
  UPDATE public.league_seasons s
  SET podium   = (SELECT jsonb_agg(jsonb_build_object('rank', f.placement, 'player_id', f.player_id, 'name', f.name)
                                   ORDER BY f.placement, f.name) FROM fin f WHERE f.kind = 'main'),
      b_podium = (SELECT jsonb_agg(jsonb_build_object('rank', f.placement, 'player_id', f.player_id, 'name', f.name)
                                   ORDER BY f.placement, f.name) FROM fin f WHERE f.kind = 'b')
  WHERE s.id = sid;

  -- Finished (and soft-deleted) rounds belong to the ended season; rounds
  -- open for registration were set up for the next one.
  UPDATE public.tournaments t
  SET season_id = sid
  WHERE t.league_id = l_id AND t.season_id IS NULL
    AND (t.status = 'completed' OR COALESCE(t.deleted, false));
  GET DIAGNOSTICS n = ROW_COUNT;

  -- The live table restarts; its last state (incl. manual points) is in the snapshot.
  DELETE FROM public.league_leaderboard WHERE league_id = l_id;

  UPDATE public.leagues
  SET season_name = nx, season_started_at = now(), updated_at = now()
  WHERE id = l_id;

  RETURN jsonb_build_object('success', true, 'season_id', sid, 'rounds', n);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.end_league_season(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.end_league_season(uuid, text, text) TO authenticated;
