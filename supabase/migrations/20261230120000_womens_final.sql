-- Women's Final: a third kind of closing tournament, next to the Finals Night
-- ('main') and the B Final ('b').
--
--   tournaments.league_final = 'women'  one per season (uniq_league_current_final),
--                      never in the league table: league_final_counts() already
--                      says no for every kind but 'main'.
--   league_seasons.w_podium   its places 1-4; NULL when not completed.
--
-- Also: merge_players now moves the merged player in the seasons' podiums too,
-- not only in the frozen standings.
--
-- Installed Android apps keep working; until they update they label a Women's
-- Final as a B Final. Idempotent.

-- ---------------------------------------------------------------------------
-- 1. Schema
-- ---------------------------------------------------------------------------
ALTER TABLE public.tournaments DROP CONSTRAINT IF EXISTS tournaments_league_final_check;
ALTER TABLE public.tournaments ADD CONSTRAINT tournaments_league_final_check
  CHECK (league_final IS NULL OR league_final IN ('main', 'b', 'women'));

ALTER TABLE public.league_seasons ADD COLUMN IF NOT EXISTS w_podium jsonb;

-- ---------------------------------------------------------------------------
-- 2. A manager may mark a round as the Women's Final. Otherwise unchanged from
-- 20261214120000.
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
  IF kind IS NOT NULL AND kind NOT IN ('main', 'b', 'women') THEN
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
-- 3. Ending a season saves the Women's Final podium. Otherwise unchanged from
-- 20261214120000.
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
                                   ORDER BY f.placement, f.name) FROM fin f WHERE f.kind = 'b'),
      w_podium = (SELECT jsonb_agg(jsonb_build_object('rank', f.placement, 'player_id', f.player_id, 'name', f.name)
                                   ORDER BY f.placement, f.name) FROM fin f WHERE f.kind = 'women')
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

-- ---------------------------------------------------------------------------
-- 4. Merging players covers the podiums. Otherwise unchanged from 20261029120000.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.merge_players(source_id uuid, target_id uuid)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = ''
AS $$
DECLARE
  src     public.players;
  tgt     public.players;
  fk      record;
  n       int;
  l_id    uuid;
  moved   jsonb := '{}'::jsonb;
  src_txt text := source_id::text;
  tgt_txt text := target_id::text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  IF source_id = target_id THEN
    RAISE EXCEPTION 'SAME_PLAYER';
  END IF;

  SELECT * INTO src FROM public.players WHERE id = source_id FOR UPDATE;
  SELECT * INTO tgt FROM public.players WHERE id = target_id FOR UPDATE;
  IF src.id IS NULL OR tgt.id IS NULL THEN
    RAISE EXCEPTION 'PLAYER_NOT_FOUND';
  END IF;
  IF src.user_id IS NOT NULL AND tgt.user_id IS NOT NULL AND src.user_id <> tgt.user_id THEN
    RAISE EXCEPTION 'BOTH_LINKED';
  END IF;

  -- Rows where both records exist under the same unique key: the target's row
  -- stays, enriched with what the source's row had.
  UPDATE public.league_members t
  SET is_active = true, left_at = NULL, joined_at = LEAST(t.joined_at, s.joined_at)
  FROM public.league_members s
  WHERE s.player_id = source_id AND t.player_id = target_id AND t.league_id = s.league_id
    AND s.is_active AND NOT t.is_active;
  UPDATE public.league_leaderboard t
  SET manual_points = COALESCE(t.manual_points, 0) + COALESCE(s.manual_points, 0)
  FROM public.league_leaderboard s
  WHERE s.player_id = source_id AND t.player_id = target_id AND t.league_id = s.league_id
    AND COALESCE(s.manual_points, 0) <> 0;

  DELETE FROM public.tournament_players s USING public.tournament_players t
  WHERE s.player_id = source_id AND t.player_id = target_id AND t.tournament_id = s.tournament_id;
  DELETE FROM public.group_players s USING public.group_players t
  WHERE s.player_id = source_id AND t.player_id = target_id AND t.group_id = s.group_id;
  DELETE FROM public.league_members s USING public.league_members t
  WHERE s.player_id = source_id AND t.player_id = target_id AND t.league_id = s.league_id;
  DELETE FROM public.league_leaderboard s USING public.league_leaderboard t
  WHERE s.player_id = source_id AND t.player_id = target_id AND t.league_id = s.league_id;
  DELETE FROM public.league_tournament_results s USING public.league_tournament_results t
  WHERE s.player_id = source_id AND t.player_id = target_id
    AND t.league_id = s.league_id AND t.tournament_id = s.tournament_id;

  -- players.user_id is uniquely indexed: free it on the source first.
  IF src.user_id IS NOT NULL AND tgt.user_id IS NULL THEN
    UPDATE public.players SET user_id = NULL WHERE id = source_id;
    UPDATE public.players SET user_id = src.user_id WHERE id = target_id;
    moved := moved || jsonb_build_object('account_link', 1);
  END IF;

  FOR fk IN
    SELECT DISTINCT c.conrelid::regclass::text AS tbl, a.attname::text AS col
    FROM pg_catalog.pg_constraint c
    JOIN pg_catalog.pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    WHERE c.contype = 'f' AND c.confrelid = 'public.players'::regclass
      AND cardinality(c.conkey) = 1
  LOOP
    EXECUTE format('UPDATE %s SET %I = $1 WHERE %I = $2', fk.tbl, fk.col, fk.col)
      USING target_id, source_id;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n > 0 THEN
      moved := moved || jsonb_build_object(fk.tbl || '.' || fk.col, n);
    END IF;
  END LOOP;

  -- Ids copied into JSONB (a uuid's text never occurs by accident).
  UPDATE public.tournaments SET playoffs = replace(playoffs::text, src_txt, tgt_txt)::jsonb
  WHERE playoffs::text LIKE '%' || src_txt || '%';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n > 0 THEN moved := moved || jsonb_build_object('tournaments.playoffs', n); END IF;

  UPDATE public.matches SET result = replace(result::text, src_txt, tgt_txt)::jsonb
  WHERE result::text LIKE '%' || src_txt || '%';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n > 0 THEN moved := moved || jsonb_build_object('matches.result', n); END IF;

  UPDATE public.matches SET live_state = replace(live_state::text, src_txt, tgt_txt)::jsonb
  WHERE live_state::text LIKE '%' || src_txt || '%';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n > 0 THEN moved := moved || jsonb_build_object('matches.live_state', n); END IF;

  UPDATE public.league_seasons
  SET standings = replace(standings::text, src_txt, tgt_txt)::jsonb,
      podium    = replace(podium::text, src_txt, tgt_txt)::jsonb,
      b_podium  = replace(b_podium::text, src_txt, tgt_txt)::jsonb,
      w_podium  = replace(w_podium::text, src_txt, tgt_txt)::jsonb
  WHERE concat(standings, podium, b_podium, w_podium) LIKE '%' || src_txt || '%';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n > 0 THEN moved := moved || jsonb_build_object('league_seasons.standings', n); END IF;

  DELETE FROM public.players WHERE id = source_id;

  FOR l_id IN
    SELECT league_id FROM public.league_members WHERE player_id = target_id
    UNION
    SELECT league_id FROM public.league_tournament_results WHERE player_id = target_id
  LOOP
    PERFORM public.rebuild_league_leaderboard(l_id);
  END LOOP;

  -- The deleted row is kept here, so a merge can be traced and undone by hand.
  INSERT INTO public.admin_audit_log (actor_id, action, target_user_id, details)
  VALUES ((SELECT auth.uid()), 'merge_players', COALESCE(tgt.user_id, src.user_id),
          jsonb_build_object('source', to_jsonb(src), 'target_id', target_id, 'moved', moved));

  RETURN jsonb_build_object('success', true, 'moved', moved);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.merge_players(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.merge_players(uuid, uuid) TO authenticated;
