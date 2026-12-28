-- Analytics tab: practice games per game (practice_games), next to the total it already had.
-- Same function as 20261229120000 with one more key; the tab before this change ignores it.
-- Idempotent: safe to run twice.

CREATE OR REPLACE FUNCTION public.get_usage_stats(p_days integer)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path = ''
AS $$
DECLARE
  v_today      date := (now() AT TIME ZONE 'Europe/Bratislava')::date;
  v_from       date;
  v_start      timestamptz;
  -- ::timestamp, or date_trunc would go through the server's time zone.
  v_month      date := date_trunc('month', v_today::timestamp)::date;
  v_last_month date := date_trunc('month', v_today::timestamp - interval '1 month')::date;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'not_authorized';
  END IF;
  IF p_days IS NULL OR p_days NOT IN (7, 30, 90) THEN
    RAISE EXCEPTION 'invalid_days';
  END IF;
  v_from := v_today - (p_days - 1);
  v_start := v_from::timestamp AT TIME ZONE 'Europe/Bratislava';

  RETURN (
    WITH counted AS (
      SELECT * FROM public.usage_counts u WHERE u.day >= v_from
    ),
    -- Same owner as get_manager_overview(), so hidden test accounts stay out.
    shown AS (
      SELECT t.id, t.created_at
      FROM public.tournaments t
      LEFT JOIN public.leagues l ON l.id = t.league_id AND COALESCE(l.deleted, false) = false
      WHERE COALESCE(t.deleted, false) = false
        AND NOT EXISTS (SELECT 1 FROM public.manager_subscriptions s
                        WHERE s.user_id = COALESCE(l.created_by, t.user_id) AND s.hidden_from_overview)
    )
    SELECT jsonb_build_object(
      'active_accounts', (
        -- refreshed_at has no time zone and holds UTC
        SELECT count(DISTINCT s.user_id) FROM auth.sessions s
        WHERE COALESCE(s.refreshed_at AT TIME ZONE 'UTC', s.updated_at) >= v_start),
      'new_accounts', (SELECT count(*) FROM auth.users a WHERE a.created_at >= v_start),
      'new_app_devices', (
        SELECT COALESCE(sum(c.count), 0) FROM counted c WHERE c.event = 'device_new' AND c.platform = 'android'),
      'this_month', (
        SELECT jsonb_build_object(
          'android', COALESCE(sum(u.count) FILTER (WHERE u.platform = 'android'), 0),
          'web',     COALESCE(sum(u.count) FILTER (WHERE u.platform = 'web'), 0))
        FROM public.usage_counts u WHERE u.event = 'device_month' AND u.day >= v_month),
      'last_month', (
        SELECT jsonb_build_object(
          'android', COALESCE(sum(u.count) FILTER (WHERE u.platform = 'android'), 0),
          'web',     COALESCE(sum(u.count) FILTER (WHERE u.platform = 'web'), 0))
        FROM public.usage_counts u WHERE u.event = 'device_month' AND u.day >= v_last_month AND u.day < v_month),
      'counting_since', (SELECT min(u.day) FROM public.usage_counts u),
      'days', (
        SELECT jsonb_agg(jsonb_build_object('day', d.day, 'android', d.android, 'web', d.web) ORDER BY d.day)
        FROM (
          SELECT v_from + n AS day,
                 COALESCE(sum(c.count) FILTER (WHERE c.platform = 'android'), 0) AS android,
                 COALESCE(sum(c.count) FILTER (WHERE c.platform = 'web'), 0) AS web
          FROM generate_series(0, p_days - 1) AS n
          LEFT JOIN counted c ON c.day = v_from + n AND c.event = 'device_day'
          GROUP BY n
        ) d),
      'features', jsonb_build_object(
        'matches', (
          SELECT count(*) FROM public.matches m JOIN shown t ON t.id = m.tournament_id
          WHERE m.status = 'completed' AND m.completed_at >= v_start),
        'tournaments', (SELECT count(*) FROM shown t WHERE t.created_at >= v_start),
        'practice', (SELECT count(*) FROM public.practice_sessions p WHERE p.finished_at >= v_start),
        -- assistant_usage.day is UTC, so questions just after Bratislava midnight on the first day fall out; accepted.
        'assistant', (SELECT COALESCE(sum(q.questions), 0) FROM public.assistant_usage q WHERE q.day >= v_from)
      ) || (
        SELECT jsonb_object_agg(e.name, COALESCE((SELECT sum(c.count) FROM counted c WHERE c.event = e.name), 0))
        FROM unnest(ARRAY['tv_open', 'export', 'qr_open', 'play_click']) AS e(name)),
      -- Only games played in the period are listed.
      'practice_games', (
        SELECT COALESCE(jsonb_object_agg(g.game, g.total), '{}'::jsonb)
        FROM (SELECT p.game, count(*) AS total FROM public.practice_sessions p
              WHERE p.finished_at >= v_start GROUP BY p.game) g),
      -- The 7 largest versions; the rest, with any stored 'other', is one 'other' row at the end.
      'versions', (
        SELECT COALESCE(jsonb_agg(jsonb_build_object('version', v.version, 'count', v.total)
                                  ORDER BY v.version = 'other', v.total DESC, v.version DESC), '[]'::jsonb)
        FROM (
          SELECT CASE WHEN r.place <= 7 THEN r.app_version ELSE 'other' END AS version, sum(r.total) AS total
          FROM (
            -- A stored 'other' is placed last, so it never takes one of the 7.
            SELECT c.app_version, sum(c.count) AS total,
                   row_number() OVER (ORDER BY c.app_version = 'other', sum(c.count) DESC, c.app_version DESC) AS place
            FROM counted c WHERE c.event = 'device_day' AND c.platform = 'android'
            GROUP BY c.app_version
          ) r
          GROUP BY 1
        ) v)
    )
  );
END;
$$;
-- Supabase grants new functions to anon by default, so PUBLIC alone is not enough.
REVOKE EXECUTE ON FUNCTION public.get_usage_stats(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_usage_stats(integer) TO authenticated;
