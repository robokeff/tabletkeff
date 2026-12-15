-- Weekly competition in each school (group): a child types a first name and grade on the tablet, earns points in the
-- ImmersiveKeff games (1 per correct answer, 5 per finished game), and sees the school's table for this week.
-- The school comes from the tablet's group: device_sync adds the group's competition code (ikt=…) to every
-- ImmersiveKeff link and folder link in the profile it sends, so no tablet app update is needed.

alter table public.groups add column if not exists compete_on boolean not null default true;
alter table public.groups add column if not exists compete_token text;
alter table public.groups add column if not exists compete_reset_at timestamptz;
update public.groups set compete_token = translate(encode(extensions.gen_random_bytes(12), 'base64'), '+/', '-_') where compete_token is null;
alter table public.groups alter column compete_token set default translate(encode(extensions.gen_random_bytes(12), 'base64'), '+/', '-_');
create unique index if not exists groups_compete_token_key on public.groups (compete_token);

create table if not exists public.compete_players (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  name text not null,
  grade text not null,
  cls text not null default '',
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);
create unique index if not exists compete_players_uniq on public.compete_players (group_id, lower(name), grade, cls);

create table if not exists public.compete_events (
  id bigserial primary key,
  player_id uuid not null references public.compete_players(id) on delete cascade,
  group_id uuid not null references public.groups(id) on delete cascade,
  game text not null default '',
  correct int not null default 0,
  done int not null default 0,
  points int not null default 0,
  day date not null default ((now() at time zone 'Asia/Jerusalem')::date),
  created_at timestamptz not null default now()
);
create index if not exists compete_events_group_at on public.compete_events (group_id, created_at);
create index if not exists compete_events_player_day on public.compete_events (player_id, day, game);

alter table public.compete_players enable row level security;
alter table public.compete_events enable row level security;
drop policy if exists compete_players_admin on public.compete_players;
create policy compete_players_admin on public.compete_players for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists compete_events_admin on public.compete_events;
create policy compete_events_admin on public.compete_events for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- The week starts on Sunday at midnight, Israel time.
create or replace function public.compete_week_start(p_at timestamptz default now()) returns timestamptz
language sql stable set search_path to 'public' as $$
  select (date_trunc('day', p_at at time zone 'Asia/Jerusalem')
          - make_interval(days => extract(dow from p_at at time zone 'Asia/Jerusalem')::int)) at time zone 'Asia/Jerusalem'
$$;

-- The table from a given moment (this week: from the week's start, or from a manual reset if later).
create or replace function public.compete_table(p_group uuid, p_from timestamptz, p_to timestamptz)
returns table (player_id uuid, name text, grade text, cls text, points bigint, games bigint, correct bigint)
language sql stable security definer set search_path to 'public' as $$
  select p.id, p.name, p.grade, p.cls, coalesce(sum(e.points), 0), coalesce(sum(e.done), 0), coalesce(sum(e.correct), 0)
  from compete_players p
  join compete_events e on e.player_id = p.id and e.created_at >= p_from and e.created_at < p_to
  where p.group_id = p_group
  group by p.id
  having coalesce(sum(e.points), 0) > 0
  order by 5 desc, 6 desc, p.name
$$;

create or replace function public.compete_from(g public.groups) returns timestamptz
language sql stable set search_path to 'public' as $$
  select greatest(compete_week_start(), coalesce(g.compete_reset_at, '-infinity'::timestamptz))
$$;

create or replace function public.compete_clean_name(p text) returns text
language sql immutable as $$ select regexp_replace(btrim(coalesce(p, '')), '\s+', ' ', 'g') $$;

-- Tablet: which school, is the competition on, and who is the child (if the tablet remembers one).
create or replace function public.compete_info(p_token text, p_player uuid default null) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare g groups; pl compete_players; pts bigint;
begin
  select * into g from groups where compete_token = p_token and length(coalesce(p_token, '')) >= 12;
  if g.id is null then return jsonb_build_object('ok', false, 'error', 'unknown_school'); end if;
  if p_player is not null then
    select * into pl from compete_players where id = p_player and group_id = g.id;
    if pl.id is not null then
      select coalesce(sum(points), 0) into pts from compete_events where player_id = pl.id and created_at >= compete_from(g);
    end if;
  end if;
  return jsonb_build_object('ok', true, 'school', g.name, 'on', g.compete_on and g.active,
    'player', case when pl.id is null then null else jsonb_build_object('id', pl.id, 'name', pl.name, 'grade', pl.grade, 'cls', pl.cls, 'points', pts) end);
end $$;

-- Tablet: a child joins with a first name and grade (and class number if they like).
-- If that name is already in that class, the tablet asks "is that you?" and sends p_same = true.
create or replace function public.compete_join(p_token text, p_name text, p_grade text, p_cls text default '', p_same boolean default false) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare g groups; pl compete_players; nm text := compete_clean_name(p_name); c text := btrim(coalesce(p_cls, ''));
begin
  select * into g from groups where compete_token = p_token and length(coalesce(p_token, '')) >= 12;
  if g.id is null then return jsonb_build_object('ok', false, 'error', 'unknown_school'); end if;
  if not (g.compete_on and g.active) then return jsonb_build_object('ok', false, 'error', 'off'); end if;
  if char_length(nm) < 2 or char_length(nm) > 20 or nm !~ '^[א-תa-zA-Z][א-תa-zA-Z ''׳"״.-]*$' then
    return jsonb_build_object('ok', false, 'error', 'bad_name');
  end if;
  if p_grade is null or p_grade not in ('גן','א','ב','ג','ד','ה','ו','ז','ח','ט','י','יא','יב') then return jsonb_build_object('ok', false, 'error', 'bad_grade'); end if;
  if c !~ '^[0-9]{0,2}$' then return jsonb_build_object('ok', false, 'error', 'bad_class'); end if;
  select * into pl from compete_players where group_id = g.id and lower(name) = lower(nm) and grade = p_grade and cls = c;
  if pl.id is not null and not p_same then return jsonb_build_object('ok', false, 'error', 'exists', 'name', pl.name); end if;
  if pl.id is null then
    if (select count(*) from compete_players where group_id = g.id) >= 3000 then return jsonb_build_object('ok', false, 'error', 'full'); end if;
    insert into compete_players (group_id, name, grade, cls) values (g.id, nm, p_grade, c) returning * into pl;
  else
    update compete_players set last_seen = now() where id = pl.id;
  end if;
  return jsonb_build_object('ok', true, 'player', jsonb_build_object('id', pl.id, 'name', pl.name, 'grade', pl.grade, 'cls', pl.cls,
    'points', (select coalesce(sum(points), 0) from compete_events where player_id = pl.id and created_at >= compete_from(g))));
end $$;

-- Tablet: points from the games. p_events = [{game, correct, done}]. 1 point per correct answer, 5 per finished game,
-- at most 80 points a day from one game and 500 a day in all, so repeating the easiest game does not win the week.
create or replace function public.compete_score(p_token text, p_player uuid, p_events jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare g groups; pl compete_players; e jsonb; gm text; cr int; dn int; raw int; got int; left_game int; left_day int;
  today date := (now() at time zone 'Asia/Jerusalem')::date; added int := 0;
begin
  select * into g from groups where compete_token = p_token and length(coalesce(p_token, '')) >= 12;
  if g.id is null then return jsonb_build_object('ok', false, 'error', 'unknown_school'); end if;
  if not (g.compete_on and g.active) then return jsonb_build_object('ok', false, 'error', 'off'); end if;
  select * into pl from compete_players where id = p_player and group_id = g.id;
  if pl.id is null then return jsonb_build_object('ok', false, 'error', 'no_player'); end if;
  if jsonb_typeof(p_events) <> 'array' then return jsonb_build_object('ok', false, 'error', 'bad_events'); end if;
  for e in select * from jsonb_array_elements(p_events) limit 40 loop
    gm := left(coalesce(e->>'game', ''), 80);
    cr := least(greatest(coalesce((e->>'correct')::int, 0), 0), 30);
    dn := least(greatest(coalesce((e->>'done')::int, 0), 0), 2);
    raw := cr + 5 * dn;
    if raw = 0 then continue; end if;
    select 80 - coalesce(sum(points), 0) into left_game from compete_events where player_id = pl.id and day = today and game = gm;
    select 500 - coalesce(sum(points), 0) into left_day from compete_events where player_id = pl.id and day = today;
    got := greatest(0, least(raw, left_game, left_day));
    insert into compete_events (player_id, group_id, game, correct, done, points) values (pl.id, g.id, gm, cr, dn, got);
    added := added + got;
  end loop;
  update compete_players set last_seen = now() where id = pl.id;
  return jsonb_build_object('ok', true, 'added', added,
    'points', (select coalesce(sum(points), 0) from compete_events where player_id = pl.id and created_at >= compete_from(g)));
end $$;

-- Tablet: the school's table. Top 10 this week (all grades or one grade), the child's own place, last week's top 3.
create or replace function public.compete_board(p_token text, p_player uuid default null, p_grade text default null) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare g groups; f timestamptz; ws timestamptz := compete_week_start(); rows jsonb; me jsonb; last jsonb;
begin
  select * into g from groups where compete_token = p_token and length(coalesce(p_token, '')) >= 12;
  if g.id is null then return jsonb_build_object('ok', false, 'error', 'unknown_school'); end if;
  f := compete_from(g);
  with t as (select *, rank() over (order by points desc) rk from compete_table(g.id, f, 'infinity') where p_grade is null or grade = p_grade)
  select coalesce(jsonb_agg(jsonb_build_object('rank', rk, 'name', name, 'grade', grade, 'cls', cls, 'points', points, 'games', games, 'correct', correct, 'me', player_id = p_player) order by rk, name) filter (where rk <= 10), '[]'),
         (array_agg(jsonb_build_object('rank', rk, 'points', points, 'games', games, 'correct', correct)) filter (where player_id = p_player))[1]
    into rows, me from t;
  with t as (select *, rank() over (order by points desc) rk from compete_table(g.id, ws - interval '7 days', ws) where p_grade is null or grade = p_grade)
  select coalesce(jsonb_agg(jsonb_build_object('rank', rk, 'name', name, 'grade', grade, 'cls', cls, 'points', points) order by rk, name) filter (where rk <= 3), '[]') into last from t;
  return jsonb_build_object('ok', true, 'school', g.name, 'on', g.compete_on and g.active, 'from', f, 'ends', ws + interval '7 days',
    'top', rows, 'me', me, 'last_week', last);
end $$;

-- Teacher page: the whole table for the school, with every child (to fix a name or remove a child).
-- The school's players with this week's and all-time points (shared by the panel and the teacher page).
create or replace function public.compete_group_view(g groups) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare f timestamptz := compete_from(g);
begin
  return jsonb_build_object('group', g.name, 'on', g.compete_on, 'from', f, 'reset_at', g.compete_reset_at,
    'ends', compete_week_start() + interval '7 days',
    'players', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'grade', p.grade, 'cls', p.cls,
        'week', coalesce(w.pts, 0), 'games', coalesce(w.games, 0), 'correct', coalesce(w.cor, 0), 'total', coalesce(a.pts, 0),
        'created_at', p.created_at, 'last_seen', p.last_seen)
        order by coalesce(w.pts, 0) desc, p.grade, p.name)
      from compete_players p
      left join lateral (select sum(points) pts, sum(done) games, sum(correct) cor from compete_events where player_id = p.id and created_at >= f) w on true
      left join lateral (select sum(points) pts from compete_events where player_id = p.id) a on true
      where p.group_id = g.id), '[]'));
end $$;

create or replace function public.compete_edit_player(g groups, p_player uuid, p_name text, p_grade text, p_cls text, p_delete boolean) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare pl compete_players; nm text := compete_clean_name(p_name);
begin
  select * into pl from compete_players where id = p_player and group_id = g.id;
  if pl.id is null then raise exception 'התלמיד לא נמצא. אולי כבר נמחק.'; end if;
  if p_delete then delete from compete_players where id = pl.id; return jsonb_build_object('ok', true, 'deleted', true); end if;
  if char_length(nm) < 2 or char_length(nm) > 20 then raise exception 'השם צריך להיות בין 2 ל-20 אותיות בעברית או באנגלית'; end if;
  if p_grade is null or p_grade not in ('גן','א','ב','ג','ד','ה','ו','ז','ח','ט','י','יא','יב') then raise exception 'הכיתה לא תקינה'; end if;
  if btrim(coalesce(p_cls, '')) !~ '^[0-9]{0,2}$' then raise exception 'מספר הכיתה צריך להיות ספרה או שתיים, או ריק'; end if;
  begin
    update compete_players set name = nm, grade = p_grade, cls = btrim(coalesce(p_cls, '')) where id = pl.id;
  exception when unique_violation then raise exception 'כבר יש תלמיד בשם הזה באותה כיתה';
  end;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.compete_group_view(groups) from public, anon, authenticated;
revoke all on function public.compete_edit_player(groups, uuid, text, text, text, boolean) from public, anon, authenticated;

create or replace function public.teacher_compete(p_token text) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare g groups;
begin
  g := teacher_group(p_token);
  if g.id is null then raise exception 'הקישור לא תקף או שפג תוקפו'; end if;
  return compete_group_view(g);
end $$;

create or replace function public.teacher_compete_edit(p_token text, p_player uuid, p_name text default null, p_grade text default null, p_cls text default null, p_delete boolean default false) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare g groups;
begin
  g := teacher_group(p_token);
  if g.id is null then raise exception 'הקישור לא תקף או שפג תוקפו'; end if;
  if coalesce(g.teacher_perms->>'compete', 'true') = 'false' then raise exception 'not allowed'; end if;
  return compete_edit_player(g, p_player, p_name, p_grade, p_cls, p_delete);
end $$;

-- Panel (admins): view, edit, turn on/off, start the week over.
create or replace function public.admin_compete(p_group uuid) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare g groups;
begin
  if not is_admin() then raise exception 'אין הרשאה. צריך להיות מחובר כמנהל.'; end if;
  select * into g from groups where id = p_group;
  if g.id is null then raise exception 'הקבוצה לא נמצאה'; end if;
  return compete_group_view(g);
end $$;

create or replace function public.admin_compete_edit(p_group uuid, p_player uuid, p_name text default null, p_grade text default null, p_cls text default null, p_delete boolean default false) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare g groups;
begin
  if not is_admin() then raise exception 'אין הרשאה. צריך להיות מחובר כמנהל.'; end if;
  select * into g from groups where id = p_group;
  if g.id is null then raise exception 'הקבוצה לא נמצאה'; end if;
  return compete_edit_player(g, p_player, p_name, p_grade, p_cls, p_delete);
end $$;

create or replace function public.admin_compete_set(p_group uuid, p_on boolean default null, p_reset boolean default false, p_clear_all boolean default false) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare g groups;
begin
  if not is_admin() then raise exception 'אין הרשאה. צריך להיות מחובר כמנהל.'; end if;
  select * into g from groups where id = p_group;
  if g.id is null then raise exception 'הקבוצה לא נמצאה'; end if;
  if p_on is not null then update groups set compete_on = p_on where id = g.id; end if;
  if p_reset then update groups set compete_reset_at = now() where id = g.id; end if;
  if p_clear_all then delete from compete_players where group_id = g.id; end if;
  select * into g from groups where id = p_group;
  return compete_group_view(g);
end $$;

-- device_sync: add the school's competition code to ImmersiveKeff links and folder links in the profile.
create or replace function public.compete_tag_links(p_profile jsonb, p_token text) returns jsonb
language plpgsql immutable as $$
declare t text;
begin
  if p_profile is null or coalesce(p_token, '') = '' then return p_profile; end if;
  t := p_profile::text;
  t := regexp_replace(t, '(https://robokeff-immersive\.robokeff\.workers\.dev/[^"?\\ ]*\?[^"\\ ]*)"', '\1&ikt=' || p_token || '"', 'g');
  t := regexp_replace(t, '(https://robokeff-immersive\.robokeff\.workers\.dev/[^"?\\ ]*)"', '\1?ikt=' || p_token || '"', 'g');
  t := regexp_replace(t, '(https://robokeff\.github\.io/tabletkeff/folder\.html\?[^"\\ ]*)"', '\1&ikt=' || p_token || '"', 'g');
  return t::jsonb;
exception when others then return p_profile;
end $$;

create or replace function public.device_sync(p_device_id uuid, p_secret text, p_info jsonb) returns jsonb
language plpgsql security definer set search_path to 'public', 'extensions' as $function$
declare r jsonb; h text; tok text;
begin
  r := device_sync_full(p_device_id, p_secret, p_info);
  if r->'profile' is null or jsonb_typeof(r->'profile') = 'null' then return r; end if;
  begin
    select g.compete_token into tok from devices d join groups g on g.id = d.group_id where d.id = p_device_id;
    if tok is not null then r := jsonb_set(r, '{profile}', compete_tag_links(r->'profile', tok)); end if;
  exception when others then null;
  end;
  h := md5((r->'profile')::text);
  if h = coalesce(p_info->>'profile_hash', '') then
    return (r - 'profile') || jsonb_build_object('profile_same', true, 'profile_hash', h);
  end if;
  return r || jsonb_build_object('profile_hash', h);
end $function$;

revoke all on function public.compete_table(uuid, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.compete_info(text, uuid) to anon, authenticated;
grant execute on function public.compete_join(text, text, text, text, boolean) to anon, authenticated;
grant execute on function public.compete_score(text, uuid, jsonb) to anon, authenticated;
grant execute on function public.compete_board(text, uuid, text) to anon, authenticated;
grant execute on function public.teacher_compete(text) to anon, authenticated;
grant execute on function public.teacher_compete_edit(text, uuid, text, text, text, boolean) to anon, authenticated;
revoke all on function public.admin_compete(uuid) from public, anon;
revoke all on function public.admin_compete_edit(uuid, uuid, text, text, text, boolean) from public, anon;
revoke all on function public.admin_compete_set(uuid, boolean, boolean, boolean) from public, anon;
grant execute on function public.admin_compete(uuid) to authenticated;
grant execute on function public.admin_compete_edit(uuid, uuid, text, text, text, boolean) to authenticated;
grant execute on function public.admin_compete_set(uuid, boolean, boolean, boolean) to authenticated;
