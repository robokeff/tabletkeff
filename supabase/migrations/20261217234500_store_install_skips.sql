-- Store installs that failed: stop trying them again by themselves and list them in the panel.
-- Works with agent v100 (no tablet change): for a skipped app the server sends a placeholder apk_url,
-- so PlayInstaller (which only takes apps with an empty apk_url) leaves it alone, while the app stays
-- in the profile list (so nothing gets uninstalled if the store finishes it later in the background).
-- The APK path then fails at once on the placeholder (unknown URL scheme) with no download.

create table if not exists public.device_store_skips (
  device_id  uuid not null references public.devices(id) on delete cascade,
  package    text not null,
  status     text,
  fails      int  not null default 1,
  first_at   timestamptz not null default now(),
  last_at    timestamptz not null default now(),
  primary key (device_id, package)
);
alter table public.device_store_skips enable row level security;
drop policy if exists admin_all on public.device_store_skips;
create policy admin_all on public.device_store_skips for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- failure reported by the tablet → skip it from now on; installed → remove from the list
create or replace function public.store_skips_from_device() returns trigger
language plpgsql security definer set search_path = public as $$
declare k text; v text;
begin
  if new.info -> 'play_status' is distinct from old.info -> 'play_status' and jsonb_typeof(new.info -> 'play_status') = 'object' then
    for k, v in select key, value #>> '{}' from jsonb_each(new.info -> 'play_status') loop
      if v like 'failed%' and v not like 'failed: no google account%' and v is distinct from (old.info -> 'play_status' ->> k) then
        insert into device_store_skips (device_id, package, status) values (new.id, k, left(v, 500))
        on conflict (device_id, package) do update set status = excluded.status, fails = device_store_skips.fails + 1, last_at = now();
      elsif v in ('installed', 'up to date', 'updated') then
        delete from device_store_skips where device_id = new.id and package = k;
      end if;
    end loop;
  end if;
  return new;
exception when others then return new;
end $$;
drop trigger if exists trg_store_skips on public.devices;
create trigger trg_store_skips after update of info on public.devices
  for each row execute function public.store_skips_from_device();

-- "install from store" pressed in the panel → try everything again (per app: payload.only = package)
create or replace function public.store_skips_clear_on_command() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.type = 'install_play' and coalesce(new.payload->>'auto', '') = '' then
    if coalesce(new.payload->>'only', '') = '' then
      delete from device_store_skips where device_id = new.device_id;
    else
      delete from device_store_skips where device_id = new.device_id and package = new.payload->>'only';
    end if;
  end if;
  return new;
exception when others then return new;
end $$;
drop trigger if exists trg_store_skips_clear on public.commands;
create trigger trg_store_skips_clear before insert on public.commands
  for each row execute function public.store_skips_clear_on_command();

-- the apps sent to a tablet: skipped store apps get the placeholder (unless already installed)
create or replace function public.apps_for(p_apps jsonb, d devices)
 returns jsonb language sql stable set search_path to 'public' as $function$
  with base as (
    select case when coalesce(d.info->>'google_account','') <> '' then coalesce(p_apps,'[]'::jsonb)
      else coalesce((select jsonb_agg(a) from jsonb_array_elements(coalesce(p_apps,'[]'::jsonb)) a
        where coalesce(a->>'apk_url','') <> ''
           or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(d.installed_apps) = 'array' then d.installed_apps else '[]'::jsonb end) i
                      where i->>'package' = a->>'package')), '[]'::jsonb) end as apps
  )
  select coalesce((select jsonb_agg(
      case when coalesce(a->>'apk_url','') = ''
             and exists (select 1 from device_store_skips s where s.device_id = d.id and s.package = a->>'package')
             and not exists (select 1 from jsonb_array_elements(case when jsonb_typeof(d.installed_apps) = 'array' then d.installed_apps else '[]'::jsonb end) i
                             where i->>'package' = a->>'package')
           then a || jsonb_build_object('apk_url', 'skip:store-install-failed', 'store_skipped', true)
           else a end order by ord)
    from base, jsonb_array_elements(base.apps) with ordinality as x(a, ord)), '[]'::jsonb)
$function$;

-- failures the tablets already report now
insert into public.device_store_skips (device_id, package, status)
select d.id, s.key, left(s.value, 500)
from public.devices d, jsonb_each_text(case when jsonb_typeof(d.info->'play_status') = 'object' then d.info->'play_status' else '{}'::jsonb end) s
where s.value like 'failed%' and s.value not like 'failed: no google account%'
on conflict do nothing;
