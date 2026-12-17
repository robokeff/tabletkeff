-- Screensaver per group, from one media library.
-- media_library: every picture and video uploaded for screensavers (name, kind, public URL, storage path).
-- groups.screensaver: null = the profile's screensaver; {"enabled":false} = off for this group;
--   {"enabled":true,"items":[media ids in order],"idle_min":3,"seconds":8} = the group's own.
-- The tablet gets settings.screensaver = {enabled, idle_min, seconds, images:[urls], video:url}.
-- Agent v100 already shows "images"; "video" needs the next agent version.

-- 1. public bucket for the files (the tablets download them by URL); only the admin can upload / replace / delete
insert into storage.buckets (id, name, public, allowed_mime_types)
values ('screensaver', 'screensaver', true, array['image/png','image/jpeg','image/webp','image/gif','video/mp4','video/webm','video/quicktime'])
on conflict (id) do nothing;
drop policy if exists screensaver_admin_insert on storage.objects;
create policy screensaver_admin_insert on storage.objects for insert to authenticated with check (bucket_id = 'screensaver' and public.is_admin());
drop policy if exists screensaver_admin_update on storage.objects;
create policy screensaver_admin_update on storage.objects for update to authenticated using (bucket_id = 'screensaver' and public.is_admin());
drop policy if exists screensaver_admin_delete on storage.objects;
create policy screensaver_admin_delete on storage.objects for delete to authenticated using (bucket_id = 'screensaver' and public.is_admin());
drop policy if exists screensaver_admin_select on storage.objects;
create policy screensaver_admin_select on storage.objects for select to authenticated using (bucket_id = 'screensaver' and public.is_admin());

-- 2. the library
create table if not exists public.media_library (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null check (kind in ('image', 'video')),
  url text not null,
  path text,
  mime text,
  size_bytes bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.media_library enable row level security;
drop policy if exists media_library_admin on public.media_library;
create policy media_library_admin on public.media_library for all to authenticated using (public.is_admin()) with check (public.is_admin());

alter table public.groups add column if not exists screensaver jsonb;

-- 3. what the tablet gets for its group ('{}' = keep the profile's screensaver)
create or replace function public.group_screensaver(g groups) returns jsonb
language sql stable security definer set search_path = public as $f$
  select case
    when g.id is null or g.screensaver is null then '{}'::jsonb
    when coalesce((g.screensaver->>'enabled')::boolean, false) = false then jsonb_build_object('screensaver', jsonb_build_object('enabled', false))
    else jsonb_build_object('screensaver', jsonb_build_object(
      'enabled', true,
      'source', 'group',
      'idle_min', greatest(1, coalesce((g.screensaver->>'idle_min')::int, 3)),
      'seconds', greatest(2, coalesce((g.screensaver->>'seconds')::int, 8)),
      'images', coalesce((select jsonb_agg(m.url order by i.ord) from jsonb_array_elements_text(coalesce(g.screensaver->'items', '[]'::jsonb)) with ordinality i(mid, ord)
                          join media_library m on m.id::text = i.mid and m.kind = 'image'), '[]'::jsonb),
      'video', (select m.url from jsonb_array_elements_text(coalesce(g.screensaver->'items', '[]'::jsonb)) with ordinality i(mid, ord)
                join media_library m on m.id::text = i.mid and m.kind = 'video' order by i.ord limit 1)))
  end
$f$;
revoke all on function public.group_screensaver(groups) from public, anon;

-- 4. add it to the tablet's settings in device_sync_full, right after the group's screen timeout
do $do$
declare d text := pg_get_functiondef('public.device_sync_full'::regproc);
  anchor text := $a$case when g.screen_timeout_sec is not null then jsonb_build_object('screen_timeout_sec', g.screen_timeout_sec) else '{}'::jsonb end$a$;
begin
  if position('group_screensaver(g)' in d) > 0 then return; end if;
  if position(anchor in d) = 0 then raise exception 'device_sync_full changed: screensaver merge not added'; end if;
  execute replace(d, anchor, anchor || ' || group_screensaver(g)');
end $do$;
