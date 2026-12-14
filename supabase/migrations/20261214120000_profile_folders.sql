-- Folders of links and apps per profile (14.12.2026).
-- Agent v100 has no folders, so each folder reaches the tablet as one link tile that opens
-- folder.html (a page on the panel site) with the folder's links; links in a folder are sent
-- with show=false (still allowed, no tile of their own). Apps in a folder stay on the home screen
-- until an agent version that reads profile.folders.

alter table public.profiles add column if not exists folders jsonb not null default '[]'::jsonb;

-- valid folders of a profile, in order
create or replace function public.profile_folder_list(p profiles)
returns table (f jsonb, o bigint) language sql stable set search_path = public as $$
  select x, ord from jsonb_array_elements(case when jsonb_typeof(p.folders) = 'array' then p.folders else '[]'::jsonb end) with ordinality t(x, ord)
  where jsonb_typeof(x) = 'object' and coalesce(trim(x->>'name'), '') <> '' and coalesce(x->>'id', '') ~ '^[0-9a-zA-Z-]{8,40}$'
$$;

-- folders with only the links/apps that are really in the profile (for agents that know folders)
create or replace function public.profile_folders(p profiles)
returns jsonb language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', fl.f->>'id', 'name', left(trim(fl.f->>'name'), 60), 'emoji', coalesce(fl.f->>'emoji', ''), 'color', coalesce(fl.f->>'color', ''),
      'icon', coalesce(fl.f->>'icon', ''),
      'links', coalesce((select jsonb_agg(u order by uo) from jsonb_array_elements_text(coalesce(fl.f->'links', '[]'::jsonb)) with ordinality t(u, uo)
                 where exists (select 1 from jsonb_array_elements(coalesce(p.links, '[]'::jsonb)) l where link_key(l->>'url') = link_key(u))), '[]'::jsonb),
      'apps', coalesce((select jsonb_agg(a order by ao) from jsonb_array_elements_text(coalesce(fl.f->'apps', '[]'::jsonb)) with ordinality t(a, ao)
                 where exists (select 1 from jsonb_array_elements(coalesce(p.apps, '[]'::jsonb)) x where x->>'package' = a)), '[]'::jsonb)
    ) order by fl.o), '[]'::jsonb)
  from profile_folder_list(p) fl
$$;

-- the links a tablet gets: folder tiles + profile links (links in a folder hidden from the home screen)
create or replace function public.profile_home_links(p profiles, g groups)
returns jsonb language sql stable set search_path = public as $$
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
                then x || jsonb_build_object('show', false, 'in_folder', (select i.fid from infolder i where i.k = link_key(x->>'url')))
                else x end x, o
    from jsonb_array_elements(merge_links(p.links, g.extra_links)) with ordinality t(x, o)
  ),
  t as (select coalesce(jsonb_agg(t order by o), '[]'::jsonb) j from tiles),
  b as (select coalesce(jsonb_agg(x order by o), '[]'::jsonb) j from base)
  select case when coalesce(p.settings->>'folders_pos', 'start') = 'end' then b.j || t.j else t.j || b.j end from t, b
$$;

-- folder page on the tablet (folder.html): name, look and links of one folder
create or replace function public.folder_view(p_profile uuid, p_folder text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare p profiles; f jsonb; ls jsonb;
begin
  select * into p from profiles where id = p_profile;
  if p.id is null then return null; end if;
  select fl.f into f from profile_folder_list(p) fl where fl.f->>'id' = p_folder limit 1;
  if f is null then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object('title', coalesce(nullif(trim(l->>'title'), ''), l->>'url'), 'url', l->>'url') order by uo), '[]'::jsonb) into ls
  from jsonb_array_elements_text(coalesce(f->'links', '[]'::jsonb)) with ordinality t(u, uo)
  cross join lateral (select l from jsonb_array_elements(coalesce(p.links, '[]'::jsonb)) l where link_key(l->>'url') = link_key(u) limit 1) x;
  return jsonb_build_object('name', left(trim(f->>'name'), 60), 'emoji', coalesce(f->>'emoji', ''), 'color', coalesce(f->>'color', ''),
    'links', links_with_icons(ls));
end $$;

revoke all on function public.profile_folder_list(profiles) from public, anon;
revoke all on function public.profile_folders(profiles) from public, anon;
revoke all on function public.profile_home_links(profiles, groups) from public, anon;
revoke all on function public.folder_view(uuid, text) from public;
grant execute on function public.folder_view(uuid, text) to anon, authenticated;

-- device_sync_full: links through profile_home_links, plus profile.folders
do $$
declare d text;
begin
  d := pg_get_functiondef('public.device_sync_full(uuid,text,jsonb)'::regprocedure);
  if position('links_with_icons(merge_links(p.links, g.extra_links))' in d) = 0 then
    raise exception 'device_sync_full: links expression not found';
  end if;
  d := replace(d, '''links'', links_with_icons(merge_links(p.links, g.extra_links))',
                  '''links'', links_with_icons(profile_home_links(p, g)), ''folders'', profile_folders(p)');
  execute d;
end $$;
