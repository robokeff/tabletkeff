-- Camera and gallery per group or per tablet (ברוך, 18.12.2026: "מצלמה וגלריה ... ברמת קבוצה או ברמת מכשיר").
-- Order: tablet > group > profile. camera_mode: 'on' = camera works and the camera + gallery icons are on the
-- home screen; 'off' = camera blocked; null = as above it (profile settings stay as they are).
-- Works with agent 100, no tablet change:
--   * settings.block_camera (false/true) is applied by Policy.applyDeviceSettings on every sync.
--   * the camera/gallery packages go into profile.apps, so Filter unhides them, they enter the lock-task
--     list and get a tile; their apk_url is a placeholder so the store never tries to install them
--     (same trick as device_store_skips), and a package missing on that model simply shows no tile.
--   * a package that was sent once stays in the list forever (devices.camera_sent): agent 100 uninstalls
--     packages that leave the list, and that must never happen to a built-in camera or gallery.
--     After "off" the icon may stay, but the camera itself is blocked (permission denied + block_camera).
alter table public.groups  add column if not exists camera_mode text check (camera_mode in ('on', 'off'));
alter table public.devices add column if not exists camera_mode text check (camera_mode in ('on', 'off'));
alter table public.devices add column if not exists camera_sent text[] not null default '{}';

-- which built-in camera/gallery packages to send to this tablet
create or replace function public.device_camera_packages(d devices) returns text[]
language sql stable security definer set search_path = public as $f$
  select array(select distinct x from unnest(
    case when lower(coalesce(d.manufacturer, '')) like 'samsung%'
      then array['com.sec.android.app.camera', 'com.sec.android.gallery3d']
      else array['com.android.camera2', 'com.mediatek.camera', 'com.android.camera', 'com.android.gallery3d',
                 'com.google.android.apps.photos', 'com.google.android.apps.photosgo'] end
    || coalesce((select array_agg(i->>'package') from jsonb_array_elements(
         case when jsonb_typeof(d.installed_apps) = 'array' then d.installed_apps else '[]'::jsonb end) i
         where (i->>'package') ~* '(\.camera2?$|gallery|\.photos(go)?$|snapcam)'), '{}')) x
    where x is not null and x <> '')
$f$;
revoke all on function public.device_camera_packages(devices) from public, anon, authenticated;

-- settings part: block_camera from the tablet or the group
create or replace function public.device_camera(d devices, g groups) returns jsonb
language sql stable security definer set search_path = public as $f$
  select case coalesce(d.camera_mode, g.camera_mode)
    when 'on' then '{"block_camera": false}'::jsonb
    when 'off' then '{"block_camera": true}'::jsonb
    else '{}'::jsonb end
$f$;
revoke all on function public.device_camera(devices, groups) from public, anon, authenticated;

-- apps part: adds the camera + gallery when on, and keeps every package sent before (no uninstall)
create or replace function public.camera_apps(p_apps jsonb, d devices, g groups) returns jsonb
language plpgsql volatile security definer set search_path = public as $f$
declare
  v_on boolean := coalesce(d.camera_mode, g.camera_mode) = 'on';
  v_pkgs text[] := case when v_on then device_camera_packages(d) else '{}' end;
  v_all text[];
  v_apps jsonb := coalesce(p_apps, '[]'::jsonb);
  v_have text[];
  k text;
begin
  v_all := array(select distinct x from unnest(v_pkgs || coalesce(d.camera_sent, '{}')) x);
  if coalesce(array_length(v_all, 1), 0) = 0 then return v_apps; end if;
  if v_on and not (v_pkgs <@ coalesce(d.camera_sent, '{}')) then
    update devices set camera_sent = v_all where id = d.id;
  end if;
  v_have := array(select a->>'package' from jsonb_array_elements(v_apps) a);
  foreach k in array v_all loop
    if k = any(v_have) then continue; end if;
    v_apps := v_apps || jsonb_build_array(jsonb_build_object(
      'package', k,
      'name', case when k ~* '(gallery|photos)' then 'גלריה' else 'מצלמה' end,
      'apk_url', 'skip:built-in-camera',
      'camera_ok', v_on,
      'camera_gallery', true));
  end loop;
  return v_apps;
exception when others then
  return coalesce(p_apps, '[]'::jsonb);
end $f$;
revoke all on function public.camera_apps(jsonb, devices, groups) from public, anon, authenticated;

do $do$
declare f text := pg_get_functiondef('public.device_sync_full'::regproc);
  a_apps text := 'apps_for(apps_with_lock(p.apps, g.app_lock), d)';
  a_set text := '|| device_brightness(d, g, p)';
begin
  if position('camera_apps(' in f) > 0 then return; end if;
  if position(a_apps in f) = 0 or position(a_set in f) = 0 then
    raise exception 'device_sync_full changed: camera/gallery not added';
  end if;
  f := replace(f, a_apps, 'camera_apps(' || a_apps || ', d, g)');
  f := replace(f, a_set, a_set || ' || device_camera(d, g)');
  execute f;
end $do$;
