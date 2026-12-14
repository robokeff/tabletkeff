-- 1) Storage: uploads to the media bucket use upsert, which also needs SELECT on storage.objects.
--    Without it every upload (folder icons, brand logos, app icons) failed with
--    "new row violates row-level security policy".
drop policy if exists media_admin_select on storage.objects;
create policy media_admin_select on storage.objects for select to authenticated
  using (bucket_id = 'media' and public.is_admin());

-- 2) Error log of the tablets site: one row per distinct error, with a counter.
create table if not exists public.site_errors (
  id          bigserial primary key,
  fp          text not null unique,               -- fingerprint: same error = same row
  source      text not null check (source in ('panel', 'tablet_page', 'tablet', 'server')),
  area        text not null default '',           -- where: "storage media", "rpc device_sync", "folder.html", "app install" ...
  message     text not null,
  details     jsonb not null default '{}'::jsonb,
  url         text,
  user_agent  text,
  device_id   uuid references public.devices(id) on delete set null,
  count       integer not null default 1,
  first_at    timestamptz not null default now(),
  last_at     timestamptz not null default now(),
  resolved    boolean not null default false,
  resolved_at timestamptz,
  note        text
);
create index if not exists site_errors_last_idx on public.site_errors (resolved, last_at desc);

alter table public.site_errors enable row level security;
drop policy if exists site_errors_admin on public.site_errors;
create policy site_errors_admin on public.site_errors for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- internal: add or count an error (an error that comes back after "handled" opens again)
create or replace function public.site_error_add(p_source text, p_area text, p_message text, p_details jsonb,
                                                 p_url text, p_ua text, p_device uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_msg text := left(coalesce(nullif(trim(p_message), ''), 'שגיאה בלי הודעה'), 800);
  v_area text := left(coalesce(trim(p_area), ''), 120);
  v_det jsonb := case when p_details is null or jsonb_typeof(p_details) <> 'object' then '{}'::jsonb
                      when length(p_details::text) > 6000 then jsonb_build_object('cut', left(p_details::text, 6000))
                      else p_details end;
  v_fp text;
begin
  -- numbers / ids / file names change between repeats of the same error: leave them out of the fingerprint
  v_fp := md5(p_source || '|' || v_area || '|' || coalesce(p_device::text, '') || '|' ||
              regexp_replace(regexp_replace(v_msg, '[0-9a-f]{8}-[0-9a-f-]{27,}', '#', 'gi'), '[0-9]+', '#', 'g'));
  -- protection against floods: at most 300 reports a minute, at most 5000 different errors kept
  if (select count(*) from site_errors where last_at > now() - interval '1 minute') > 300 then return; end if;
  insert into site_errors as s (fp, source, area, message, details, url, user_agent, device_id)
  select v_fp, p_source, v_area, v_msg, v_det, left(p_url, 600), left(p_ua, 300), p_device
  where exists (select 1 from site_errors where fp = v_fp) or (select count(*) from site_errors) < 5000
  on conflict (fp) do update set count = s.count + 1, last_at = now(), message = excluded.message,
    details = excluded.details, url = coalesce(excluded.url, s.url), user_agent = coalesce(excluded.user_agent, s.user_agent),
    resolved = false, resolved_at = null;
end $$;
revoke all on function public.site_error_add(text, text, text, jsonb, text, text, uuid) from public, anon, authenticated;

-- public: the panel (signed in) and the tablet pages (folder.html, videos.html) report here
create or replace function public.log_site_error(p_source text, p_area text, p_message text,
                                                 p_details jsonb default '{}'::jsonb, p_url text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_src text := case when p_source = 'panel' and auth.uid() is not null then 'panel' else 'tablet_page' end;
begin
  perform site_error_add(v_src, p_area, p_message, p_details, p_url,
    current_setting('request.headers', true)::jsonb ->> 'user-agent', null);
exception when others then null;  -- the log must never break the page
end $$;
revoke all on function public.log_site_error(text, text, text, jsonb, text) from public;
grant execute on function public.log_site_error(text, text, text, jsonb, text) to anon, authenticated;

-- 3) What the tablets already report, with no new agent version:
-- a) crashes of the tablet app
create or replace function public.site_errors_from_crash() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform site_error_add('tablet', 'קריסת אפליקציית הטאבלט', coalesce(new.message, 'קריסה'),
    jsonb_build_object('version', new.version, 'thread', new.thread, 'stack', left(coalesce(new.stack, ''), 4000)),
    null, null, new.device_id);
  return new;
exception when others then return new;
end $$;
drop trigger if exists site_errors_crash on public.crash_reports;
create trigger site_errors_crash after insert on public.crash_reports for each row execute function public.site_errors_from_crash();

-- b) store apps that failed to install (info.play_status: package -> "failed: ...")
create or replace function public.site_errors_from_device() returns trigger
language plpgsql security definer set search_path = public as $$
declare k text; v text;
begin
  if new.info -> 'play_status' is distinct from old.info -> 'play_status' and jsonb_typeof(new.info -> 'play_status') = 'object' then
    for k, v in select key, value #>> '{}' from jsonb_each(new.info -> 'play_status') loop
      if v like 'failed%' and v is distinct from (old.info -> 'play_status' ->> k) then
        perform site_error_add('tablet', 'התקנת אפליקציה מהחנות',
          'האפליקציה ' || k || ' לא הותקנה: ' || left(v, 300),
          jsonb_build_object('package', k, 'status', v), null, null, new.id);
      end if;
    end loop;
  end if;
  return new;
exception when others then return new;
end $$;
drop trigger if exists site_errors_device on public.devices;
create trigger site_errors_device after update of info on public.devices for each row execute function public.site_errors_from_device();

-- c) commands that failed on a tablet (not the harmless "duplicate, done once")
create or replace function public.site_errors_from_command() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'failed' and old.status is distinct from 'failed' and coalesce(new.result, '') not like '%כפול%' then
    perform site_error_add('tablet', 'פקודה ' || new.type, 'הפקודה ' || new.type || ' נכשלה: ' || left(coalesce(new.result, ''), 400),
      jsonb_build_object('command_id', new.id, 'payload', new.payload), null, null, new.device_id);
  end if;
  return new;
exception when others then return new;
end $$;
drop trigger if exists site_errors_command on public.commands;
create trigger site_errors_command after update of status on public.commands for each row execute function public.site_errors_from_command();
