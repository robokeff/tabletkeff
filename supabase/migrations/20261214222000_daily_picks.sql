-- "המלצת היום": 2–3 links the admin marks in the profile (settings.daily.urls), changing every day (Israel time).
-- v100 shows them through one home-screen tile that opens daily.html (same way as folders).

create or replace function public.daily_picks(p profiles) returns jsonb language sql stable set search_path to 'public' as $$
  with c as (select coalesce(p.settings->'daily', '{}'::jsonb) c),
  m as (
    select x.l, row_number() over (order by u.uo) - 1 as i
    from c, jsonb_array_elements_text(case when jsonb_typeof(c.c->'urls') = 'array' then c.c->'urls' else '[]'::jsonb end) with ordinality u(url, uo)
    cross join lateral (select l from jsonb_array_elements(coalesce(p.links, '[]'::jsonb)) l
                        where jsonb_typeof(l) = 'object' and link_key(l->>'url') = link_key(u.url) limit 1) x
  ),
  n as (select count(*)::int cnt from m),
  k as (select least(greatest(coalesce(nullif(c.c->>'count', '')::int, 3), 1), 5) k from c),
  d as (select ((now() at time zone 'Asia/Jerusalem')::date - date '1970-01-01') d),
  r as (select m.l, case when n.cnt <= k.k then m.i else ((m.i - (d.d * k.k) % n.cnt) + n.cnt) % n.cnt end pos, k.k from m, n, k, d)
  select coalesce(jsonb_agg(jsonb_build_object('title', coalesce(nullif(trim(r.l->>'title'), ''), r.l->>'url'), 'url', r.l->>'url') order by r.pos), '[]'::jsonb)
  from r where r.pos < r.k
$$;

-- the home-screen tile (empty array when off or nothing is marked)
create or replace function public.daily_tile(p profiles) returns jsonb language sql stable set search_path to 'public' as $$
  select case when coalesce((p.settings->'daily'->>'enabled')::boolean, false) and jsonb_array_length(daily_picks(p)) > 0
    then jsonb_build_array(jsonb_build_object(
      'title', left(trim(coalesce(nullif(trim(p.settings->'daily'->>'emoji'), '') || ' ', '') || coalesce(nullif(trim(p.settings->'daily'->>'title'), ''), 'המלצת היום')), 60),
      'url', 'https://robokeff.github.io/tabletkeff/daily.html?p=' || p.id,
      'show', true, 'daily', true,
      'icon', case when coalesce(p.settings->'daily'->>'icon', '') ~ '^https://' then p.settings->'daily'->>'icon' else 'https://robokeff.github.io/tabletkeff/daily-icon.png' end))
    else '[]'::jsonb end
$$;

-- what daily.html shows (anyone with the tablet's link can open it, like folder_view)
create or replace function public.daily_view(p_profile uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare p profiles; c jsonb;
begin
  select * into p from profiles where id = p_profile;
  if p.id is null then return null; end if;
  c := coalesce(p.settings->'daily', '{}'::jsonb);
  if not coalesce((c->>'enabled')::boolean, false) then return jsonb_build_object('off', true); end if;
  return jsonb_build_object(
    'title', coalesce(nullif(trim(c->>'title'), ''), 'המלצת היום'),
    'emoji', coalesce(nullif(trim(c->>'emoji'), ''), '⭐'),
    'note', left(coalesce(trim(c->>'note'), ''), 200),
    'date', to_char((now() at time zone 'Asia/Jerusalem')::date, 'DD.MM.YYYY'),
    'links', links_with_icons(daily_picks(p)));
end $$;
revoke all on function public.daily_view(uuid) from public;
grant execute on function public.daily_view(uuid) to anon, authenticated;

create or replace function public.profile_home_links(p profiles, g groups) returns jsonb language sql stable set search_path to 'public' as $function$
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
  select daily_tile(p) || case when coalesce(p.settings->>'folders_pos', 'start') = 'end' then b.j || t.j else t.j || b.j end from t, b
$function$;
