-- League Finals: follow-ups after review.
--
--   1. leagues.scoring_rules.finalsCountInTable (default false): the main
--      Finals' placement points also count in the league table. The B Final
--      never does.
--   2. set_league_final(t_id, kind): a manager marks a current-season round
--      as the Finals Night / B Final, or back as a normal round.
--   3. Ending a season also takes unplayed Finals with it, so they do not
--      block the next season's Finals (one of each kind per season).
--
-- After 1 or 2 the client recalculates the league (results are re-upserted,
-- so the trigger below re-decides the points). Idempotent.

-- ---------------------------------------------------------------------------
-- 1. Does a tournament of this kind count in the league table?
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.league_final_counts(l_id uuid, kind text)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SET search_path = ''
AS $$
  SELECT kind IS NULL
      OR (kind = 'main' AND COALESCE((SELECT (l.scoring_rules->>'finalsCountInTable')::boolean
                                      FROM public.leagues l WHERE l.id = l_id), false));
$$;

CREATE OR REPLACE FUNCTION public.league_results_final_zero_points()
  RETURNS trigger
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = ''
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.tournaments t
             WHERE t.id = NEW.tournament_id
               AND NOT public.league_final_counts(NEW.league_id, t.league_final)) THEN
    NEW.points_awarded := 0;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.league_results_final_zero_points() FROM PUBLIC, anon, authenticated;

-- Rebuild: Finals count only when the setting says so. Otherwise unchanged
-- from 20261211120000.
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
    WHERE r.league_id = l_id AND COALESCE(t.deleted, false) = false AND t.season_id IS NULL AND public.league_final_counts(l_id, t.league_final)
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
      AND t.season_id IS NULL AND public.league_final_counts(l_id, t.league_final)
      AND m.status = 'completed' AND m.player1_id IS NOT NULL
    UNION ALL
    SELECT m.player2_id, COALESCE(m.player2_legs, 0), COALESCE(m.player1_legs, 0)
    FROM public.matches m JOIN public.tournaments t ON t.id = m.tournament_id
    WHERE t.league_id = l_id AND t.status = 'completed' AND COALESCE(t.deleted, false) = false
      AND t.season_id IS NULL AND public.league_final_counts(l_id, t.league_final)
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
        AND COALESCE(t.deleted, false) = false AND t.season_id IS NULL AND public.league_final_counts(l_id, t.league_final)
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.rebuild_league_leaderboard(uuid) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Mark a current-season league round as main / b Finals, or NULL.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_league_final(t_id uuid, kind text)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = ''
AS $$
DECLARE
  l_id uuid;
BEGIN
  IF kind IS NOT NULL AND kind NOT IN ('main', 'b') THEN
    RETURN jsonb_build_object('success', false, 'error', 'bad_kind');
  END IF;
  SELECT t.league_id INTO l_id FROM public.tournaments t
  WHERE t.id = t_id AND t.season_id IS NULL AND NOT COALESCE(t.deleted, false);
  IF l_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;
  IF NOT public.can_manage_league(l_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;
  BEGIN
    UPDATE public.tournaments SET league_final = kind, updated_at = now() WHERE id = t_id;
  EXCEPTION WHEN unique_violation THEN
    RETURN jsonb_build_object('success', false, 'error', 'already_exists');
  END;
  RETURN jsonb_build_object('success', true);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.set_league_final(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_league_final(uuid, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Season end also takes unplayed Finals. Otherwise unchanged from
-- 20261213120000.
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
    -- Same order as the app's leaderboard: points, the league's tiebreakers
    -- (at most the 5 known keys; an absent key is NULL and changes nothing), name.
    SELECT lb.*, p.name,
           row_number() OVER (ORDER BY COALESCE(lb.total_points, 0) DESC,
                                       public.league_tiebreak_value(lb, o.tb->>0) DESC NULLS LAST,
                                       public.league_tiebreak_value(lb, o.tb->>1) DESC NULLS LAST,
                                       public.league_tiebreak_value(lb, o.tb->>2) DESC NULLS LAST,
                                       public.league_tiebreak_value(lb, o.tb->>3) DESC NULLS LAST,
                                       public.league_tiebreak_value(lb, o.tb->>4) DESC NULLS LAST,
                                       p.name) AS rank
    FROM public.league_leaderboard lb
    JOIN public.players p ON p.id = lb.player_id
    CROSS JOIN (SELECT public.league_tiebreakers(l.scoring_rules) AS tb
                FROM public.leagues l WHERE l.id = l_id) o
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

  -- Finished (and soft-deleted) rounds and every Finals (played or not)
  -- belong to the ended season; other rounds open for registration were set
  -- up for the next one.
  UPDATE public.tournaments t
  SET season_id = sid
  WHERE t.league_id = l_id AND t.season_id IS NULL
    AND (t.status = 'completed' OR COALESCE(t.deleted, false) OR t.league_final IS NOT NULL);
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
