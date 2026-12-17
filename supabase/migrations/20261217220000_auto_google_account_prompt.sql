-- Google account window pops up by itself on a new tablet (works with agent v100, no new agent needed).
-- While a new tablet (first 2 days after enrollment) reports no Google account, the server queues the
-- existing "add_google_account" command every 5 minutes, until an account is added.
-- The 2-day limit: the sign-in window opens the kiosk for a few minutes, so tablets already in class are left alone.
-- Skipped while the tablet is in admin mode (the sign-in window is already open), when the profile turned off
-- "google_account_setup", or when a store app already installed (some tablets hide the account).
create or replace function public.auto_google_account_prompt() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_setup boolean;
begin
  if new.enrolled_at is null or new.enrolled_at < now() - interval '2 days' then return new; end if;
  if coalesce(new.status, '') = 'retired' or new.kiosk_state = 'admin' then return new; end if;
  if new.info is null or not (new.info ? 'google_account') or new.info->>'google_account' is not null then return new; end if;
  if exists (select 1 from jsonb_each_text(coalesce(new.info->'play_status','{}'::jsonb)) s
             where s.value in ('installed','installing','updated','updating','up to date')) then return new; end if;
  select (p.settings->>'google_account_setup')::boolean into v_setup
    from groups g join profiles p on p.id = g.profile_id where g.id = new.group_id;
  if v_setup is false then return new; end if;
  if exists (select 1 from commands where device_id = new.id and type = 'add_google_account'
             and (created_at > now() - interval '5 minutes' or status in ('pending','sent'))) then return new; end if;
  insert into commands (device_id, type, payload) values (new.id, 'add_google_account', jsonb_build_object('auto', true));
  return new;
exception when others then
  return new;  -- never break the tablet's report
end $$;

drop trigger if exists trg_auto_google_account on public.devices;
create trigger trg_auto_google_account after update of info on public.devices
  for each row when (new.info is distinct from old.info)
  execute function public.auto_google_account_prompt();
