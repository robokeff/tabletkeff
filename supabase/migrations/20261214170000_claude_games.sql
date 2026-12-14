-- "משחקי קלוד": admin-only mark on whitelist links that were made with Claude.
-- Lives only in library (admin RLS). Tablets get profile.links objects (title/url/show/icon) and never this column.
alter table public.library add column if not exists claude_game boolean not null default false;

create or replace function public.is_claude_game_url(p_url text) returns boolean
language sql immutable set search_path = public as $$
  select coalesce(p_url, '') ~* '^https?://(www\.)?(robokeff-immersive\.robokeff\.workers\.dev(/|$|\?)|claude\.ai/public/artifacts/|[a-z0-9-]+\.claude\.site(/|$))'
$$;

-- new links made here are marked automatically (on insert only, so removing the mark in the panel sticks)
create or replace function public.library_mark_claude() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.kind = 'link' and (coalesce(new.source, '') = 'immersivekeff' or public.is_claude_game_url(new.url)) then
    new.claude_game := true;
  end if;
  return new;
end $$;

drop trigger if exists library_mark_claude on public.library;
create trigger library_mark_claude before insert on public.library
  for each row execute function public.library_mark_claude();

update public.library set claude_game = true
  where kind = 'link' and not claude_game and (coalesce(source, '') = 'immersivekeff' or public.is_claude_game_url(url));
