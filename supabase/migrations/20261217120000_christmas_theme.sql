-- Christmas theme switch (docs/superpowers/specs/2026-12-17-christmas-theme-design.md).
-- Admins pick who sees the decorations: nobody, admins only or everyone.
-- Players never read the table: get_christmas_theme() answers true/false for the caller.
-- Additive only and idempotent: safe to run twice; older app builds ignore it.

CREATE TABLE IF NOT EXISTS public.theme_settings (
  id                 boolean     PRIMARY KEY DEFAULT true CHECK (id),
  christmas_audience text        NOT NULL DEFAULT 'off' CHECK (christmas_audience IN ('off', 'admins', 'everyone')),
  updated_at         timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.theme_settings DEFAULT VALUES ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.theme_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage theme settings" ON public.theme_settings;
CREATE POLICY "Admins manage theme settings" ON public.theme_settings
  FOR ALL TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

REVOKE ALL ON public.theme_settings FROM anon;

-- The one way players (signed in or not, TV screens included) learn whether to decorate.
CREATE OR REPLACE FUNCTION public.get_christmas_theme()
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path = ''
AS $$
  SELECT coalesce(bool_or(
    s.christmas_audience = 'everyone'
    OR (s.christmas_audience = 'admins' AND (SELECT public.is_admin()))
  ), false)
  FROM public.theme_settings s;
$$;
REVOKE EXECUTE ON FUNCTION public.get_christmas_theme() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_christmas_theme() TO anon, authenticated;
