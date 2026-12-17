-- Several Google accounts for the tablets, handed out by the server (no passwords are stored).
-- Every new tablet without a Google account gets the next active account that still has room
-- (max_devices, default 30). The tablet receives that address as settings.google_email, which agent v100
-- already types into Google's sign-in screen (needs Tabletkeff's accessibility service on the tablet).
create table if not exists public.google_accounts (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  max_devices int not null default 30 check (max_devices > 0),
  outside_devices int not null default 0 check (outside_devices >= 0),  -- devices on this account that Tabletkeff doesn't see
  active boolean not null default true,
  note text,
  created_at timestamptz not null default now()
);
alter table public.google_accounts enable row level security;
drop policy if exists google_accounts_admin on public.google_accounts;
create policy google_accounts_admin on public.google_accounts for all to authenticated using (public.is_admin()) with check (public.is_admin());

alter table public.devices add column if not exists google_account_id uuid references public.google_accounts(id) on delete set null;

-- the tablet's Google address: the account already on it, else the one assigned to it, else the next one with room
create or replace function public.device_google_email(d devices) returns jsonb
language plpgsql security definer set search_path = public as $f$
declare v_id uuid; v_email text; v_on text := lower(nullif(d.info->>'google_account', ''));
begin
  if d.id is null then return '{}'::jsonb; end if;
  if v_on is not null then
    -- an account is already on the tablet: link it to the list if it is there, nothing to type
    select id into v_id from google_accounts where lower(email) = v_on;
    if v_id is not null and d.google_account_id is distinct from v_id then
      update devices set google_account_id = v_id where id = d.id;
    end if;
    return '{}'::jsonb;
  end if;
  select email into v_email from google_accounts where id = d.google_account_id and active;
  if v_email is null then
    select a.id, a.email into v_id, v_email from google_accounts a
     where a.active and (select count(*) from devices x where x.google_account_id = a.id and coalesce(x.status, '') <> 'retired' and x.id <> d.id) + a.outside_devices < a.max_devices
     order by a.created_at, a.email limit 1;
    if v_id is null then return '{}'::jsonb; end if;   -- no account with room: the profile's / default address stays
    update devices set google_account_id = v_id where id = d.id;
  end if;
  return jsonb_build_object('google_email', v_email);
exception when others then
  return '{}'::jsonb;  -- never break the tablet's sync
end $f$;
revoke all on function public.device_google_email(devices) from public, anon, authenticated;

-- add it to the tablet's settings (after the group screensaver)
do $do$
declare d text := pg_get_functiondef('public.device_sync_full'::regproc);
  anchor text := '|| group_screensaver(g)';
begin
  if position('device_google_email(d)' in d) > 0 then return; end if;
  if position(anchor in d) = 0 then raise exception 'device_sync_full changed: google email merge not added'; end if;
  d := replace(d, anchor, anchor || ' || device_google_email(d)');
  -- a tablet not in a group yet has no profile: the default address is the one handed out too
  if position($a$'google_email_default', coalesce(gs.google_email, '')$a$ in d) = 0 then raise exception 'device_sync_full changed: default email not found'; end if;
  d := replace(d, $a$'google_email_default', coalesce(gs.google_email, '')$a$, $a$'google_email_default', coalesce(device_google_email(d)->>'google_email', gs.google_email, '')$a$);
  execute d;
end $do$;

-- the address used until now becomes the first account in the list, and tablets already signed in to it are linked
-- (11 more devices outside Tabletkeff are on it, per ברוך: 20 of 30 in all)
insert into public.google_accounts (email, note, outside_devices)
select lower(trim(google_email)), 'החשבון שהיה בשימוש עד עכשיו', 11 from public.settings_global where id = 1 and coalesce(trim(google_email), '') like '%@%'
on conflict (email) do nothing;
update public.devices x set google_account_id = a.id from public.google_accounts a
 where lower(x.info->>'google_account') = a.email and x.google_account_id is null;

-- auto prompt: while Tabletkeff's accessibility service is off the address can't be typed in by itself,
-- so first open the accessibility screen (open_a11y), then the Google window
create or replace function public.auto_google_account_prompt() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_setup boolean;
  v_type text;
begin
  if new.enrolled_at is null or new.enrolled_at < now() - interval '2 days' then return new; end if;
  if coalesce(new.status, '') = 'retired' or new.kiosk_state = 'admin' then return new; end if;
  if new.info is null or not (new.info ? 'google_account') or new.info->>'google_account' is not null then return new; end if;
  if exists (select 1 from jsonb_each_text(coalesce(new.info->'play_status','{}'::jsonb)) s
             where s.value in ('installed','installing','updated','updating','up to date')) then return new; end if;
  select (p.settings->>'google_account_setup')::boolean into v_setup
    from groups g join profiles p on p.id = g.profile_id where g.id = new.group_id;
  if v_setup is false then return new; end if;
  if exists (select 1 from commands where device_id = new.id and type in ('add_google_account', 'open_a11y')
             and (created_at > now() - interval '5 minutes' or status in ('pending','sent'))) then return new; end if;
  v_type := case when coalesce((new.info->>'remote_ready')::boolean, false) then 'add_google_account' else 'open_a11y' end;
  insert into commands (device_id, type, payload) values (new.id, v_type, jsonb_build_object('auto', true));
  return new;
exception when others then
  return new;  -- never break the tablet's report
end $$;
