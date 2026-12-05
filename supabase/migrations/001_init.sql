-- Tabletkeff MDM — schema
create extension if not exists pgcrypto with schema extensions;

-- ---------- tables ----------
create table public.admins (
  user_id uuid primary key references auth.users on delete cascade,
  created_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  apps jsonb not null default '[]'::jsonb,      -- [{package,name,apk_url,version_code}]
  links jsonb not null default '[]'::jsonb,     -- [{title,url,color}]
  settings jsonb not null default '{"landscape":true,"exit_code":"1234","restrict_sites":false,"allowed_domains":[]}'::jsonb,
  schedule jsonb not null default '{"enabled":false,"days":{}}'::jsonb, -- days: {"0":{"open":"08:00","close":"14:00"}} 0=Sunday
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  profile_id uuid references public.profiles on delete set null,
  is_test boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.devices (
  id uuid primary key default gen_random_uuid(),
  secret_hash text not null,
  name text,
  group_id uuid references public.groups on delete set null,
  status text not null default 'pending' check (status in ('pending','active','retired')),
  manufacturer text,
  model text,
  android_version text,
  app_version int,
  battery int,
  charging boolean,
  lat double precision,
  lng double precision,
  location_at timestamptz,
  ssid text,
  kiosk_state text,                              -- what the device reports: open|closed|admin
  manual_state text check (manual_state in ('open','closed')), -- admin override of schedule
  last_seen timestamptz,
  enrolled_at timestamptz not null default now()
);
create index on public.devices (group_id);

create table public.commands (
  id bigint generated always as identity primary key,
  device_id uuid not null references public.devices on delete cascade,
  type text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending','sent','done','failed')),
  result text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  done_at timestamptz
);
create index on public.commands (device_id, status);

create table public.settings_global (
  id int primary key default 1 check (id = 1),
  enroll_secret text not null default encode(extensions.gen_random_bytes(16),'hex'),
  agent_version_code int not null default 0,
  agent_apk_url text,
  agent_checksum text,
  sync_interval_sec int not null default 60
);
insert into public.settings_global default values;

create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid default auth.uid(),
  action text not null,
  details jsonb
);

-- ---------- admin access (RLS) ----------
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

do $$
declare t text;
begin
  foreach t in array array['admins','profiles','groups','devices','commands','settings_global','audit_log'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy admin_all on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
end $$;

-- first user that signs up becomes the admin; nobody after that
create or replace function public.claim_admin() returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return false; end if;
  if exists (select 1 from public.admins) then
    return exists (select 1 from public.admins where user_id = auth.uid());
  end if;
  insert into public.admins(user_id) values (auth.uid());
  return true;
end $$;
revoke all on function public.claim_admin() from public, anon;
grant execute on function public.claim_admin() to authenticated;

create or replace function public.touch_profile() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
create trigger profiles_touch before update on public.profiles for each row execute function public.touch_profile();

-- ---------- device API (called by tablets with the anon key) ----------
create or replace function public.device_enroll(p_enroll_secret text, p_info jsonb)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_secret text := encode(gen_random_bytes(24), 'hex');
  v_id uuid;
begin
  if p_enroll_secret is null or p_enroll_secret <> (select enroll_secret from settings_global where id = 1) then
    raise exception 'bad enroll secret';
  end if;
  insert into devices (secret_hash, name, manufacturer, model, android_version, app_version, last_seen)
  values (encode(digest(v_secret, 'sha256'), 'hex'),
          coalesce(p_info->>'model', 'טאבלט'),
          p_info->>'manufacturer', p_info->>'model', p_info->>'android_version',
          nullif(p_info->>'app_version','')::int, now())
  returning id into v_id;
  update devices set name = name || ' ' || upper(left(v_id::text, 4)) where id = v_id;
  return jsonb_build_object('device_id', v_id, 'device_secret', v_secret);
end $$;

create or replace function public.device_auth(p_device_id uuid, p_secret text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not exists (select 1 from devices where id = p_device_id and status <> 'retired'
                 and secret_hash = encode(digest(coalesce(p_secret,''), 'sha256'), 'hex')) then
    raise exception 'unauthorized';
  end if;
end $$;
revoke all on function public.device_auth(uuid, text) from public, anon, authenticated;

create or replace function public.device_sync(p_device_id uuid, p_secret text, p_info jsonb)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  d devices;
  g groups;
  p profiles;
  v_cmds jsonb;
  gs settings_global;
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
    android_version = coalesce(p_info->>'android_version', android_version)
  where id = p_device_id
  returning * into d;

  select * into g from groups where id = d.group_id;
  select * into p from profiles where id = g.profile_id;
  select * into gs from settings_global where id = 1;

  -- hand out pending commands; resend ones not acknowledged within 10 minutes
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

create or replace function public.device_ack(p_device_id uuid, p_secret text, p_command_id bigint, p_ok boolean, p_result text)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  perform device_auth(p_device_id, p_secret);
  update commands set status = case when p_ok then 'done' else 'failed' end,
                      result = left(p_result, 2000), done_at = now()
  where id = p_command_id and device_id = p_device_id;
end $$;

revoke all on function public.device_enroll(text, jsonb) from public;
revoke all on function public.device_sync(uuid, text, jsonb) from public;
revoke all on function public.device_ack(uuid, text, bigint, boolean, text) from public;
grant execute on function public.device_enroll(text, jsonb) to anon, authenticated;
grant execute on function public.device_sync(uuid, text, jsonb) to anon, authenticated;
grant execute on function public.device_ack(uuid, text, bigint, boolean, text) to anon, authenticated;

-- ---------- admin helper: send one command to many devices ----------
create or replace function public.send_command(p_device_ids uuid[], p_type text, p_payload jsonb default '{}'::jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not is_admin() then raise exception 'not admin'; end if;
  insert into commands (device_id, type, payload)
  select unnest(p_device_ids), p_type, coalesce(p_payload, '{}'::jsonb);
  get diagnostics n = row_count;
  insert into audit_log (action, details) values ('command', jsonb_build_object('type', p_type, 'devices', p_device_ids, 'payload', p_payload));
  return n;
end $$;
revoke all on function public.send_command(uuid[], text, jsonb) from public, anon;
grant execute on function public.send_command(uuid[], text, jsonb) to authenticated;

-- live updates in the panel
alter publication supabase_realtime add table public.devices, public.commands;
