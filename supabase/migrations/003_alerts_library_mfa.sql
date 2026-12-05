-- school area for each group (alerts when a tablet leaves it)
alter table public.groups
  add column lat double precision,
  add column lng double precision,
  add column radius_m int not null default 300;

-- wrong admin-code attempts reported by tablets
alter table public.devices
  add column exit_fails int not null default 0,
  add column exit_fail_at timestamptz;

-- alert thresholds
alter table public.settings_global
  add column alert_offline_hours int not null default 48,
  add column alert_battery int not null default 15;

-- reusable links/apps (RoboKeff bundle etc.) to add to any profile
create table public.library (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('link','app')),
  title text not null,
  url text,
  package text,
  apk_url text,
  version_code int default 0,
  created_at timestamptz not null default now()
);
alter table public.library enable row level security;
create policy admin_all on public.library for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- admins who turned on two-step verification must sign in with it
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public, auth as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
     and (coalesce(auth.jwt()->>'aal', 'aal1') = 'aal2'
          or not exists (select 1 from auth.mfa_factors where user_id = auth.uid() and status = 'verified'));
$$;

-- device_sync: also count wrong exit-code attempts
create or replace function public.device_sync(p_device_id uuid, p_secret text, p_info jsonb)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  d devices;
  g groups;
  p profiles;
  v_cmds jsonb;
  gs settings_global;
  v_fails int := coalesce(nullif(p_info->>'exit_fails_new','')::int, 0);
begin
  perform device_auth(p_device_id, p_secret);

  update devices set
    last_seen = now(),
    battery = coalesce(nullif(p_info->>'battery','')::int, battery),
    charging = coalesce((p_info->>'charging')::boolean, charging),
    lat = coalesce(nullif(p_info->>'lat','')::float8, lat),
    lng = coalesce(nullif(p_info->>'lng','')::float8, lng),
    location_at = case when p_info ? 'lat' then now() else location_at end,
    ssid = coalesce(p_info->>'ssid', ssid),
    kiosk_state = coalesce(p_info->>'kiosk_state', kiosk_state),
    app_version = coalesce(nullif(p_info->>'app_version','')::int, app_version),
    android_version = coalesce(p_info->>'android_version', android_version),
    exit_fails = exit_fails + v_fails,
    exit_fail_at = case when v_fails > 0 then now() else exit_fail_at end
  where id = p_device_id
  returning * into d;

  if v_fails > 0 then
    insert into audit_log (user_id, action, details)
    values (null, 'exit_code_failed', jsonb_build_object('devices', jsonb_build_array(p_device_id), 'count', v_fails, 'name', d.name));
  end if;

  select * into g from groups where id = d.group_id;
  select * into p from profiles where id = g.profile_id;
  select * into gs from settings_global where id = 1;

  with picked as (
    update commands set status = 'sent', sent_at = now()
    where device_id = p_device_id
      and (status = 'pending' or (status = 'sent' and sent_at < now() - interval '10 minutes'))
    returning id, type, payload, created_at
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'type', type, 'payload', payload) order by created_at), '[]'::jsonb)
  into v_cmds from picked;

  return jsonb_build_object(
    'device', jsonb_build_object('name', d.name, 'status', d.status, 'group', g.name, 'manual_state', d.manual_state),
    'profile', case when p.id is null then null else jsonb_build_object(
        'id', p.id, 'name', p.name, 'apps', p.apps, 'links', p.links,
        'settings', p.settings, 'schedule', p.schedule, 'updated_at', p.updated_at) end,
    'commands', v_cmds,
    'agent', jsonb_build_object('version_code', gs.agent_version_code, 'apk_url', gs.agent_apk_url),
    'sync_interval_sec', gs.sync_interval_sec,
    'server_time', now()
  );
end $$;
