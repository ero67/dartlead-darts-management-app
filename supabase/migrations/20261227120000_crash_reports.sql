-- Crash reports: the app sends one when a screen breaks, admins read them in the
-- admin panel. One row per crash (same message, place and version) with a counter.
-- Anyone may report, signed in or not, so report_crash() is the only way in: it cuts
-- long texts and keeps at most 200 rows, for at most 90 days. No user id or e-mail is stored.
-- Additive only and idempotent: safe to run twice; older app builds ignore it.

CREATE TABLE IF NOT EXISTS public.crash_reports (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  fingerprint     text        NOT NULL UNIQUE,
  kind            text        NOT NULL,
  message         text        NOT NULL,
  stack           text,
  component_stack text,
  path            text,
  app_version     text,
  platform        text,
  user_agent      text,
  count           integer     NOT NULL DEFAULT 1,
  first_seen      timestamptz NOT NULL DEFAULT now(),
  last_seen       timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.crash_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins read crash reports" ON public.crash_reports;
CREATE POLICY "Admins read crash reports" ON public.crash_reports
  FOR SELECT TO authenticated USING ((SELECT public.is_admin()));
DROP POLICY IF EXISTS "Admins delete crash reports" ON public.crash_reports;
CREATE POLICY "Admins delete crash reports" ON public.crash_reports
  FOR DELETE TO authenticated USING ((SELECT public.is_admin()));

REVOKE ALL ON public.crash_reports FROM anon, authenticated;
GRANT SELECT, DELETE ON public.crash_reports TO authenticated;

CREATE OR REPLACE FUNCTION public.report_crash(p_report jsonb)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = ''
AS $$
DECLARE
  v_kind    text := left(coalesce(p_report ->> 'kind', 'error'), 20);
  v_message text := left(coalesce(nullif(p_report ->> 'message', ''), 'Unknown error'), 500);
  v_version text := left(p_report ->> 'appVersion', 40);
BEGIN
  INSERT INTO public.crash_reports AS c
    (fingerprint, kind, message, stack, component_stack, path, app_version, platform, user_agent)
  VALUES (
    -- Place: the top line of the stack and the nearest React component, because
    -- "Cannot read properties of undefined" can be many different bugs.
    md5(concat_ws('|', v_kind, v_message, v_version,
      split_part(p_report ->> 'stack', E'\n', 2),
      substring(p_report ->> 'componentStack' from '\m([A-Z]\w+)(?:@| \()'))),
    v_kind,
    v_message,
    left(p_report ->> 'stack', 4000),
    left(p_report ->> 'componentStack', 4000),
    left(p_report ->> 'path', 200),
    v_version,
    left(p_report ->> 'platform', 20),
    left(p_report ->> 'userAgent', 300)
  )
  ON CONFLICT (fingerprint) DO UPDATE SET
    count = c.count + 1,
    last_seen = now(),
    stack = EXCLUDED.stack,
    component_stack = EXCLUDED.component_stack,
    path = EXCLUDED.path,
    platform = EXCLUDED.platform,
    user_agent = EXCLUDED.user_agent;

  DELETE FROM public.crash_reports
  WHERE last_seen < now() - interval '90 days'
     OR id IN (SELECT id FROM public.crash_reports ORDER BY last_seen DESC, first_seen DESC OFFSET 200);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.report_crash(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.report_crash(jsonb) TO anon, authenticated;
