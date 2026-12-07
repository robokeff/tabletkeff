-- ImmersiveKeff (projection rooms) reads its activity catalog and school list from Tabletkeff.
-- Read-only, and only with the token kept in settings_global.immersive_token
-- (copy it to Cloudflare as the secret MDM_CATALOG_TOKEN of the robokeff-immersive worker).
alter table public.settings_global add column if not exists immersive_token text;
update public.settings_global set immersive_token = encode(extensions.gen_random_bytes(24), 'hex') where id = 1 and immersive_token is null;

create or replace function public.immersive_catalog(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare
  v_token text;
begin
  select immersive_token into v_token from settings_global where id = 1;
  if v_token is null or p_token is null or p_token <> v_token then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return jsonb_build_object(
    -- every link in the library, with its grades and subjects (by name)
    'links', coalesce((select jsonb_agg(jsonb_build_object(
        'id', l.id, 'name', l.title, 'url', l.url, 'description', coalesce(l.description, ''),
        'image_url', coalesce(l.image_url, l.icon_url), 'grades', coalesce(to_jsonb(l.grades), '[]'::jsonb),
        'subjects', coalesce(to_jsonb(l.subjects), '[]'::jsonb), 'updated_at', l.created_at) order by l.created_at)
      from library l where l.kind = 'link' and coalesce(l.url, '') <> ''), '[]'::jsonb),
    -- schools = active groups (test groups left out)
    'schools', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name) order by g.name)
      from groups g where coalesce(g.active, true) and not coalesce(g.is_test, false)), '[]'::jsonb),
    -- what each school already has on its tablets: the profile's links and the group's extra links
    'school_links', coalesce((select jsonb_agg(distinct jsonb_build_object('school_id', g.id, 'link_id', l.id))
      from groups g
      left join profiles p on p.id = g.profile_id
      cross join lateral (
        select x from jsonb_array_elements(coalesce(p.links, '[]'::jsonb)) x
        union all select x from jsonb_array_elements(coalesce(g.extra_links, '[]'::jsonb)) x
      ) items
      join library l on l.kind = 'link' and link_key(l.url) = link_key(items.x->>'url')
      where coalesce(g.active, true) and not coalesce(g.is_test, false)
        and coalesce((items.x->>'show')::boolean, true)), '[]'::jsonb)
  );
end $$;

revoke all on function public.immersive_catalog(text) from public;
grant execute on function public.immersive_catalog(text) to anon, authenticated;
