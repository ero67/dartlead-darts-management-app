-- search_users ignores accents: "stastny" finds "Šťastný" and the other way round.
-- Folds like src/utils/searchText.js (decompose, drop the accent marks). Otherwise
-- the function of 20261025120000: same signature, columns, limits and access checks.
CREATE OR REPLACE FUNCTION public.search_users(search_term text)
  RETURNS TABLE (id uuid, email text, full_name text, role text)
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path = ''
AS $$
DECLARE
  term     text := regexp_replace(normalize(btrim(COALESCE(search_term, '')), NFD), '[\u0300-\u036f]', '', 'g');
  pattern  text;
  admin    boolean := public.is_admin();
BEGIN
  IF NOT public.is_manager_or_admin() THEN
    RAISE EXCEPTION 'Only managers and administrators can search users';
  END IF;
  IF length(term) < 3 THEN
    RETURN;
  END IF;
  pattern := '%' || replace(replace(replace(term, '\', '\\'), '%', '\%'), '_', '\_') || '%';

  RETURN QUERY
  SELECT
    u.id,
    u.email::text,
    public.user_display_name(u.raw_user_meta_data),
    CASE WHEN admin THEN COALESCE(u.raw_app_meta_data ->> 'role', 'user') END::text
  FROM auth.users u
  -- One field per line, so a term never matches across two of them.
  WHERE regexp_replace(normalize(concat_ws(E'\n',
      u.email,
      public.user_display_name(u.raw_user_meta_data),
      u.raw_user_meta_data ->> 'full_name',
      u.raw_user_meta_data ->> 'name'
    ), NFD), '[\u0300-\u036f]', '', 'g') ILIKE pattern
  ORDER BY u.created_at DESC
  LIMIT CASE WHEN admin THEN 20 ELSE 10 END;
END;
$$;
