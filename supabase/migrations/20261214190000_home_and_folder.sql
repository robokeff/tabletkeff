-- A link marked for the home screen (show != false) stays on the home screen even when it is also inside a folder.
-- Links that are only allowed (show = false) appear only inside their folder, as before.
CREATE OR REPLACE FUNCTION public.profile_home_links(p profiles, g groups)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with fl as (select * from profile_folder_list(p)),
  plinks as (select distinct link_key(l->>'url') k from jsonb_array_elements(coalesce(p.links, '[]'::jsonb)) l),
  infolder as (
    select link_key(u) k, (array_agg(fl.f->>'id' order by fl.o))[1] fid
    from fl, jsonb_array_elements_text(coalesce(fl.f->'links', '[]'::jsonb)) u
    where link_key(u) in (select k from plinks) group by 1
  ),
  tiles as (
    select jsonb_build_object(
      'title', left(trim(fl.f->>'name'), 60),
      'url', 'https://robokeff.github.io/tabletkeff/folder.html?p=' || p.id || '&f=' || (fl.f->>'id'),
      'show', true, 'folder', fl.f->>'id',
      'icon', case when coalesce(fl.f->>'icon', '') ~ '^https://' then fl.f->>'icon' else 'https://robokeff.github.io/tabletkeff/folder-icon.png' end) t, fl.o
    from fl where exists (select 1 from infolder i where i.fid = fl.f->>'id')
  ),
  base as (
    select case when jsonb_typeof(x) = 'object' and exists (select 1 from infolder i where i.k = link_key(x->>'url'))
                then x || jsonb_build_object('in_folder', (select i.fid from infolder i where i.k = link_key(x->>'url')))
                else x end x, o
    from jsonb_array_elements(merge_links(p.links, g.extra_links)) with ordinality t(x, o)
  ),
  t as (select coalesce(jsonb_agg(t order by o), '[]'::jsonb) j from tiles),
  b as (select coalesce(jsonb_agg(x order by o), '[]'::jsonb) j from base)
  select case when coalesce(p.settings->>'folders_pos', 'start') = 'end' then b.j || t.j else t.j || b.j end from t, b
$function$;
