-- get_leagues_summary() failed for signed-out visitors ("permission denied for table
-- league_registrations"): 20261209120000 made it read that table, which anon may not
-- read since 20261025120000. The has_registrations flag now comes from a helper that
-- reads the table only if the caller may. Everything else is unchanged.
-- Same columns, safe to run twice.

-- SECURITY INVOKER on purpose: row-level security still decides which registrations
-- count, so a player does not learn about other people's requests.
-- Must stay plpgsql: Postgres checks table permissions for a whole SQL statement at
-- once, so the test and the read have to be separate statements.
CREATE OR REPLACE FUNCTION public.league_has_registrations(l_id uuid)
  RETURNS boolean
  LANGUAGE plpgsql
  STABLE
  SECURITY INVOKER
  SET search_path = ''
AS $$
BEGIN
  IF NOT has_table_privilege('public.league_registrations', 'SELECT') THEN
    RETURN false;
  END IF;
  RETURN EXISTS (SELECT 1 FROM public.league_registrations r WHERE r.league_id = l_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.league_has_registrations(uuid) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_leagues_summary()
  RETURNS TABLE (
    league_id            uuid,
    member_count         bigint,
    tournament_count     bigint,
    leader_name          text,
    leader_points        integer,
    next_round_at        timestamp with time zone,
    has_registrations    boolean,
    has_scorers          boolean,
    has_comanager        boolean,
    has_scheduled_round  boolean,
    has_tv_opened        boolean,
    latest_tournament_id uuid
  )
  LANGUAGE sql
  STABLE
  SECURITY INVOKER
  SET search_path = ''
AS $$
  SELECT
    l.id,
    (SELECT count(*) FROM public.league_members lm
      WHERE lm.league_id = l.id AND lm.left_at IS NULL),
    (SELECT count(*) FROM public.tournaments t
      WHERE t.league_id = l.id AND t.deleted = false),
    lead.name::text,
    lead.total_points,
    (SELECT min(t.starts_at) FROM public.tournaments t
      WHERE t.league_id = l.id AND t.deleted = false
        AND t.status = 'open_for_registration' AND t.starts_at > now()),
    public.league_has_registrations(l.id),
    EXISTS (SELECT 1 FROM public.league_scorers s WHERE s.league_id = l.id),
    EXISTS (SELECT 1 FROM public.league_managers m WHERE m.league_id = l.id),
    EXISTS (SELECT 1 FROM public.tournaments t
      WHERE t.league_id = l.id AND t.deleted = false AND t.starts_at IS NOT NULL),
    EXISTS (SELECT 1 FROM public.tournaments t
      WHERE t.league_id = l.id AND t.deleted = false AND t.tv_opened_at IS NOT NULL),
    (SELECT t.id FROM public.tournaments t
      WHERE t.league_id = l.id AND t.deleted = false
      ORDER BY t.created_at DESC LIMIT 1)
  FROM public.leagues l
  LEFT JOIN LATERAL (
    SELECT p.name, lb.total_points
    FROM public.league_leaderboard lb
    JOIN public.players p ON p.id = lb.player_id
    WHERE lb.league_id = l.id AND COALESCE(lb.total_points, 0) > 0
    ORDER BY lb.total_points DESC,
             COALESCE(lb.legs_won, 0) - COALESCE(lb.legs_lost, 0) DESC,
             COALESCE(lb.legs_won, 0) DESC
    LIMIT 1
  ) lead ON true
  WHERE l.deleted = false;
$$;

GRANT EXECUTE ON FUNCTION public.get_leagues_summary() TO anon, authenticated;
