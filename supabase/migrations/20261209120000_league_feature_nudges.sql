-- League feature nudges: the dashboard shows each manager the useful features
-- a league has not used yet. This adds what the app needs to tell:
-- 1. tournaments.tv_opened_at, set the first time a tournament's TV page loads
--    (mark_tv_opened is callable without login: TVs usually run signed out).
-- 2. Flags on get_leagues_summary. Columns are only appended, so installed
--    apps that read the older shape keep working.

ALTER TABLE public.tournaments ADD COLUMN IF NOT EXISTS tv_opened_at timestamptz;

CREATE OR REPLACE FUNCTION public.mark_tv_opened(t_id uuid)
  RETURNS void
  LANGUAGE sql
  SECURITY DEFINER
  SET search_path = ''
AS $$
  UPDATE public.tournaments SET tv_opened_at = now()
  WHERE id = t_id AND tv_opened_at IS NULL;
$$;

GRANT EXECUTE ON FUNCTION public.mark_tv_opened(uuid) TO anon, authenticated;

DROP FUNCTION IF EXISTS public.get_leagues_summary();

CREATE FUNCTION public.get_leagues_summary()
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
    EXISTS (SELECT 1 FROM public.league_registrations r WHERE r.league_id = l.id),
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
