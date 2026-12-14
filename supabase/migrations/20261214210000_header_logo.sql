-- Brands with no logo of their own send a header-sized logo (sharp on the tablet header) instead of the agent's built-in large logo.
CREATE OR REPLACE FUNCTION public.brand_for(b brands, g groups)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select case when b.id is null then null else
    jsonb_set(jsonb_set(brand_json(b), '{title}', to_jsonb(replace(replace(coalesce(b.title, ''), '{בית ספר}', coalesce(g.name, '')), '{school}', coalesce(g.name, '')))),
      '{logo_url}', to_jsonb(coalesce(nullif(trim(b.logo_url), ''), 'https://robokeff.github.io/tabletkeff/logo-header.png')))
  end $function$;
