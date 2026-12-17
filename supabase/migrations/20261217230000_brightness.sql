-- Screen brightness for every tablet: 100% unless the device or its group says otherwise.
-- Order: device > group > profile (settings.brightness, 0-255) > 100%.
-- Also blocks students from changing brightness (no_config_brightness), unless the profile sets it to false.
-- Works with agent 100 (it already applies settings.brightness and settings.restrictions on every sync).
alter table public.groups add column if not exists brightness int check (brightness between 5 and 100);
alter table public.devices add column if not exists brightness int check (brightness between 5 and 100);

create or replace function public.device_brightness(d devices, g groups, p profiles) returns jsonb
language plpgsql stable security definer set search_path = public as $f$
declare v int;
begin
  v := coalesce(round(d.brightness * 2.55)::int, round(g.brightness * 2.55)::int,
                nullif((p.settings->>'brightness')::int, 0), 255);
  return jsonb_build_object('brightness', greatest(13, least(255, v)),
    'restrictions', '{"no_config_brightness": true}'::jsonb || coalesce(p.settings->'restrictions', '{}'::jsonb));
exception when others then
  return '{}'::jsonb;
end $f$;
revoke all on function public.device_brightness(devices, groups, profiles) from public, anon, authenticated;

do $do$
declare d text := pg_get_functiondef('public.device_sync_full'::regproc);
  anchor text := '|| device_google_email(d)';
begin
  if position('device_brightness(d, g, p)' in d) > 0 then return; end if;
  if position(anchor in d) = 0 then raise exception 'device_sync_full changed: brightness not added'; end if;
  d := replace(d, anchor, anchor || ' || device_brightness(d, g, p)');
  execute d;
end $do$;
