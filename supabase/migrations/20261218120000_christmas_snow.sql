-- Falling snow gets its own switch (follow-up to 20261217120000_christmas_theme).
-- get_christmas_settings() answers "decorate?" and "snow?" in one call. The old
-- get_christmas_theme() stays as it is: the v1.18.0 app calls it.
-- Additive only and idempotent: safe to run twice; older app builds ignore it.

ALTER TABLE public.theme_settings ADD COLUMN IF NOT EXISTS christmas_snow boolean NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION public.get_christmas_settings()
  RETURNS TABLE (is_on boolean, snow boolean)
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path = ''
AS $$
  SELECT
    s.christmas_audience = 'everyone' OR (s.christmas_audience = 'admins' AND (SELECT public.is_admin())),
    s.christmas_snow
  FROM public.theme_settings s;
$$;
REVOKE EXECUTE ON FUNCTION public.get_christmas_settings() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_christmas_settings() TO anon, authenticated;
