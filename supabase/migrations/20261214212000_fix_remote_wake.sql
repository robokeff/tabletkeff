-- Remote control: taps / swipes from the panel failed with
-- 'record "new" has no field "active"' because remote_wake read new.active
-- in one condition that also ran for remote_events rows. Check per table.
CREATE OR REPLACE FUNCTION public.remote_wake()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare go boolean := false;
begin
  if tg_table_name = 'remote_events' then
    go := true;
  elsif tg_table_name = 'remote_sessions' then
    go := coalesce((to_jsonb(new)->>'active')::boolean, false) and coalesce(to_jsonb(new)->>'status', '') in ('waiting', '');
  end if;
  if go then
    begin perform realtime.send(jsonb_build_object('t', 'remote'), 'cmd', 'dev-' || new.device_id::text, false); exception when others then null; end;
  end if;
  return new;
end $function$;
