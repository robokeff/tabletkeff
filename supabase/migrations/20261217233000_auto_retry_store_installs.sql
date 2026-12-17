-- Store installs that failed (cancelled / timeout / store updating itself) are tried again by the server,
-- with agent 100's own "install_play" command (it clears the failed ones and installs the missing apps one by one).
-- Only outside school hours (16:00-07:00 Israel time, and all of Friday/Saturday), only when the accessibility
-- service is on and a Google account is set, at most once an hour per tablet. Nothing is removed or changed otherwise.
create or replace function public.auto_retry_store_installs() returns trigger
language plpgsql security definer set search_path = public as $$
declare t timestamp := now() at time zone 'Asia/Jerusalem';
begin
  if coalesce(new.status, '') = 'retired' or new.kiosk_state = 'admin' then return new; end if;
  if extract(hour from t) between 7 and 15 and extract(isodow from t) not in (5, 6) then return new; end if;
  if not coalesce((new.info->>'remote_ready')::boolean, false) or new.info->>'google_account' is null then return new; end if;
  if not exists (select 1 from jsonb_each_text(coalesce(new.info->'play_status', '{}'::jsonb)) s where s.value like 'failed%') then return new; end if;
  if exists (select 1 from commands where device_id = new.id and type = 'install_play'
             and (created_at > now() - interval '60 minutes' or status in ('pending', 'sent'))) then return new; end if;
  insert into commands (device_id, type, payload) values (new.id, 'install_play', jsonb_build_object('auto', true));
  return new;
exception when others then
  return new;
end $$;

drop trigger if exists trg_auto_retry_store_installs on public.devices;
create trigger trg_auto_retry_store_installs after update of info on public.devices
  for each row when (new.info is distinct from old.info) execute function public.auto_retry_store_installs();
