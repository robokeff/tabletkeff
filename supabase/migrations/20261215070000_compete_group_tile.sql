-- Weekly competition is set per group (groups.compete_on is the one switch, in the groups panel and the competition page).
-- The "🏆 תחרות השבוע" tile comes from that switch: tablet_links adds it first on the home screen when it is on
-- and removes it (even if a profile lists it) when it is off. Profiles no longer need the link.
create or replace function public.compete_tile_url() returns text language sql immutable as
$$ select 'https://robokeff-immersive.robokeff.workers.dev/compete?device=tablet' $$;

create or replace function public.tablet_links(p profiles, g groups)
 returns jsonb language sql stable set search_path to 'public' as $function$
  with l as (
    select x, o from jsonb_array_elements(links_with_icons(profile_home_links(p, g))) with ordinality t(x, o)
    where not (jsonb_typeof(x) = 'object' and coalesce(x->>'url', '') like 'https://robokeff-immersive.robokeff.workers.dev/compete%')
  ),
  tile as (
    select jsonb_build_object('title', '🏆 תחרות השבוע', 'url', compete_tile_url(), 'show', true, 'compete', true,
      'icon', 'https://robokeff-immersive.robokeff.workers.dev/tablet-icons/compete.png') x, 0::bigint o
    where coalesce(g.compete_on, false) and g.id is not null
  )
  select coalesce(jsonb_agg(case when jsonb_typeof(x) = 'object' and coalesce(x->>'show', 'true') = 'false' then x - 'icon' else x end order by o), '[]'::jsonb)
  from (select * from tile union all select * from l) u
$function$;

-- the tile now comes from the group switch, so take the hand-added copy out of profiles
update profiles set links = (
  select coalesce(jsonb_agg(x order by o), '[]'::jsonb) from jsonb_array_elements(links) with ordinality t(x, o)
  where not (jsonb_typeof(x) = 'object' and coalesce(x->>'url', '') like 'https://robokeff-immersive.robokeff.workers.dev/compete%'))
where links::text like '%robokeff-immersive.robokeff.workers.dev/compete%';

-- test player left from the live check on 2026-12-15
delete from compete_events where player_id in (select id from compete_players where name = 'בודקקלוד');
delete from compete_players where name = 'בודקקלוד';
