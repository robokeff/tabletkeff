-- 🔍 Game search on the tablet home screen (15.12.2026), with no new tablet app version.
-- Agent v100 draws the home screen natively, so search comes as one more home tile that opens search.html
-- (like folder.html). The page searches every link the tablet may open: the home screen, inside folders,
-- and links that are approved but hidden from the home screen, plus the profile's apps (shown, opened from home).
-- The tile is on when the group's switch (groups.search_on) is on, or the profile's setting settings.home_search.

alter table public.groups add column if not exists search_on boolean not null default false;

create or replace function public.search_tile(p profiles, g groups) returns jsonb
 language sql stable set search_path to 'public' as $$
  select case when p.id is not null and (coalesce(g.search_on, false) or coalesce(p.settings->>'home_search', '') = 'true')
    then jsonb_build_array(jsonb_build_object(
      'title', '🔍 חיפוש משחקים',
      'url', 'https://robokeff.github.io/tabletkeff/search.html?p=' || p.id || coalesce('&g=' || g.id, ''),
      'show', true, 'search', true,
      'icon', 'https://robokeff.github.io/tabletkeff/search-icon.png'))
    else '[]'::jsonb end
$$;

-- home links: search tile first, then the competition tile, then the rest (unchanged)
create or replace function public.tablet_links(p profiles, g groups)
 returns jsonb language sql stable set search_path to 'public' as $function$
  with l as (
    select x, o from jsonb_array_elements(links_with_icons(profile_home_links(p, g))) with ordinality t(x, o)
    where not (jsonb_typeof(x) = 'object' and coalesce(x->>'url', '') like 'https://robokeff-immersive.robokeff.workers.dev/compete%')
      and not (jsonb_typeof(x) = 'object' and coalesce(x->>'url', '') like 'https://robokeff.github.io/tabletkeff/search.html%')
  ),
  srch as (select x, -1::bigint o from jsonb_array_elements(search_tile(p, g)) x),
  tile as (
    select jsonb_build_object('title', '🏆 תחרות השבוע', 'url', compete_tile_url(), 'show', true, 'compete', true,
      'icon', 'https://robokeff-immersive.robokeff.workers.dev/tablet-icons/compete.png') x, 0::bigint o
    where coalesce(g.compete_on, false) and g.id is not null
  )
  select coalesce(jsonb_agg(case when jsonb_typeof(x) = 'object' and coalesce(x->>'show', 'true') = 'false' then x - 'icon' else x end order by o), '[]'::jsonb)
  from (select * from srch union all select * from tile union all select * from l) u
$function$;

-- the competition code goes on to the search page too, so games opened from it still count
create or replace function public.compete_tag_links(p_profile jsonb, p_token text)
 returns jsonb language plpgsql immutable as $function$
declare t text;
begin
  if p_profile is null or coalesce(p_token, '') = '' then return p_profile; end if;
  t := p_profile::text;
  t := regexp_replace(t, '(https://robokeff-immersive\.robokeff\.workers\.dev/[^"?\\ ]*\?[^"\\ ]*)"', '\1&ikt=' || p_token || '"', 'g');
  t := regexp_replace(t, '(https://robokeff-immersive\.robokeff\.workers\.dev/[^"?\\ ]*)"', '\1?ikt=' || p_token || '"', 'g');
  t := regexp_replace(t, '(https://robokeff\.github\.io/tabletkeff/folder\.html\?[^"\\ ]*)"', '\1&ikt=' || p_token || '"', 'g');
  t := regexp_replace(t, '(https://robokeff\.github\.io/tabletkeff/search\.html\?[^"\\ ]*)"', '\1&ikt=' || p_token || '"', 'g');
  return t::jsonb;
exception when others then return p_profile;
end $function$;

-- what search.html shows (anyone with the tablet's link can open it, like folder_view)
create or replace function public.search_view(p_profile uuid, p_group uuid default null) returns jsonb
 language plpgsql stable security definer set search_path to 'public' as $function$
declare p profiles; g groups; items jsonb; apps jsonb;
begin
  select * into p from profiles where id = p_profile;
  if p.id is null then return null; end if;
  if p_group is not null then select * into g from groups where id = p_group and profile_id = p.id; end if;

  with fl as (select * from profile_folder_list(p)),
  fmap as (
    select link_key(u) k, (array_agg(left(trim(fl.f->>'name'), 60) order by fl.o))[1] fname
    from fl, jsonb_array_elements_text(coalesce(fl.f->'links', '[]'::jsonb)) u group by 1
  ),
  l as materialized (
    select x, o, link_key(x->>'url') lk, url_key(x->>'url') uk
    from jsonb_array_elements(links_with_icons(merge_links(p.links, g.extra_links))) with ordinality t(x, o)
    where jsonb_typeof(x) = 'object' and coalesce(x->>'url', '') ~* '^https?://'
      and coalesce(x->>'url', '') not like 'https://robokeff-immersive.robokeff.workers.dev/compete%'
      and coalesce(x->>'url', '') not like 'https://robokeff.github.io/tabletkeff/search.html%'
  ),
  lib as materialized (
    select distinct on (y.url_key) y.url_key, left(coalesce(y.description, ''), 140) d, array_to_string(coalesce(y.subjects, '{}'), ' ') s, array_to_string(coalesce(y.grades, '{}'), ' ') gr
    from library y where y.kind = 'link' and y.url_key in (select uk from l) order by y.url_key, y.created_at desc
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'title', left(coalesce(nullif(trim(l.x->>'title'), ''), l.x->>'url'), 120),
      'url', l.x->>'url',
      'icon', l.x->>'icon',
      'folder', f.fname,
      'home', coalesce(l.x->>'show', 'true') <> 'false',
      'words', trim(coalesce(lib.s, '') || ' ' || coalesce(lib.gr, '') || ' ' || coalesce(lib.d, '')))
    order by l.o), '[]'::jsonb)
  into items
  from l left join fmap f on f.k = l.lk
  left join lib on lib.url_key = l.uk;

  with fl as (select * from profile_folder_list(p)),
  amap as (
    select a pkg, (array_agg(left(trim(fl.f->>'name'), 60) order by fl.o))[1] fname
    from fl, jsonb_array_elements_text(coalesce(fl.f->'apps', '[]'::jsonb)) a group by 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'title', left(coalesce(nullif(trim(a.x->>'name'), ''), a.x->>'package'), 120),
      'icon', case when coalesce(a.x->>'icon_url', '') ~ '^https://' then a.x->>'icon_url' else null end,
      'folder', m.fname) order by a.o), '[]'::jsonb)
  into apps
  from jsonb_array_elements(coalesce(p.apps, '[]'::jsonb)) with ordinality a(x, o)
  left join amap m on m.pkg = a.x->>'package'
  where jsonb_typeof(a.x) = 'object' and coalesce(a.x->>'package', '') <> '';

  return jsonb_build_object('items', items, 'apps', apps);
end $function$;

revoke all on function public.search_view(uuid, uuid) from public;
grant execute on function public.search_view(uuid, uuid) to anon, authenticated;
