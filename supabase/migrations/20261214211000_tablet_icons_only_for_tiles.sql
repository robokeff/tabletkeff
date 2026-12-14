-- Send icons to tablets only for links that show as tiles on the home screen.
-- The agent downloads every icon it receives, one by one, before the home icons
-- near the end of a long list; with ~570 allowed-only links the home icons lagged.
CREATE OR REPLACE FUNCTION public.tablet_links(p profiles, g groups)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select coalesce(jsonb_agg(case when jsonb_typeof(x) = 'object' and coalesce(x->>'show', 'true') = 'false' then x - 'icon' else x end order by o), '[]'::jsonb)
  from jsonb_array_elements(links_with_icons(profile_home_links(p, g))) with ordinality t(x, o)
$function$;

-- device_sync_full: use tablet_links instead of the full icon list.
do $$
declare d text;
begin
  select pg_get_functiondef(p.oid) into d from pg_proc p
   where p.proname = 'device_sync_full' and p.pronamespace = 'public'::regnamespace limit 1;
  if d is not null and position('links_with_icons(profile_home_links(p, g))' in d) > 0 then
    execute replace(d, 'links_with_icons(profile_home_links(p, g))', 'tablet_links(p, g)');
  end if;
end $$;
