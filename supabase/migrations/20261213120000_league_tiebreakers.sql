-- League table tiebreakers: a league manager chooses, in order, how players
-- with the same points are ranked (leagues.scoring_rules.tiebreakers, e.g.
-- ["appearances", "legDifference"]). Missing = ["legDifference", "legsWon"],
-- today's order, so no existing table moves.
--
-- The app sorts with src/utils/leagueOrder.js; this file applies the same
-- order where the server ranks: the archived table of an ended season
-- (end_league_season).
--
-- Idempotent: safe to run twice. Return types are unchanged.

-- ---------------------------------------------------------------------------
-- 1. One tiebreak criterion of a table row as "higher is better": placements
-- are negated, a missing placement or an unknown key is NULL (sorted last).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.league_tiebreak_value(lb public.league_leaderboard, key text)
  RETURNS numeric
  LANGUAGE sql
  IMMUTABLE
  SET search_path = ''
AS $$
  SELECT CASE key
    WHEN 'appearances'   THEN COALESCE(lb.tournaments_played, 0)
    WHEN 'legDifference' THEN COALESCE(lb.legs_won, 0) - COALESCE(lb.legs_lost, 0)
    WHEN 'legsWon'       THEN COALESCE(lb.legs_won, 0)
    WHEN 'bestPlacement' THEN -lb.best_placement
    WHEN 'avgPlacement'  THEN -lb.avg_placement
  END::numeric;
$$;

-- The league's tiebreaker list (default when unset).
CREATE OR REPLACE FUNCTION public.league_tiebreakers(rules jsonb)
  RETURNS jsonb
  LANGUAGE sql
  IMMUTABLE
  SET search_path = ''
AS $$
  SELECT CASE WHEN jsonb_typeof(rules->'tiebreakers') = 'array' THEN rules->'tiebreakers'
              ELSE '["legDifference", "legsWon"]'::jsonb END;
$$;

-- ---------------------------------------------------------------------------
-- 2. Season archive ranks by the league's order. Otherwise unchanged from
-- 20261211120000.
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
