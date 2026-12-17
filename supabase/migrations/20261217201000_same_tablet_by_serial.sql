-- A tablet that enrolls again (factory reset, reinstall, or a retry when the server was slow) gets a new row.
-- When the new row first reports its serial number and another row already has that serial,
-- the new row takes over the old row's group, name and status, and the old row is marked 'retired'
-- (kept, not deleted, so nothing is lost; the panel lists it under "same tablet more than once").
create or replace function public.devices_same_serial() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_serial text := nullif(new.info->>'serial', ''); o devices;
begin
  if v_serial is null or v_serial = 'unknown' or v_serial = coalesce(old.info->>'serial', '') then return new; end if;
  select * into o from devices
   where id <> new.id and info->>'serial' = v_serial and status <> 'retired'
   order by (group_id is not null) desc, last_seen desc nulls last limit 1;
  if o.id is null then return new; end if;
  if new.group_id is null and o.group_id is not null then
    new.group_id := o.group_id;
    new.status := o.status;
    new.name := o.name;
  end if;
  update devices set status = 'retired' where id = o.id;
  insert into audit_log (action, details)
  values ('same_tablet_reenrolled', jsonb_build_object('serial', v_serial, 'new', new.id, 'old', o.id, 'name', o.name, 'group_id', o.group_id));
  return new;
end $$;

drop trigger if exists devices_same_serial on public.devices;
create trigger devices_same_serial before update of info on public.devices
for each row execute function public.devices_same_serial();
