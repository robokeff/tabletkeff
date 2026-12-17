-- RoboKeff's own videos for the logo: a playlist the owner sets in the panel (YouTube links or uploaded files),
-- played one after the other on the promo page (promo.html) when a child taps the RoboKeff logo.
create table if not exists public.promo_videos (
  id uuid primary key default gen_random_uuid(),
  ord int not null default 0,
  kind text not null check (kind in ('youtube', 'file')),
  url text not null check (url ~ '^https://'),
  title text not null default '',
  file_path text,
  created_at timestamptz not null default now()
);
alter table public.promo_videos enable row level security;
drop policy if exists admin_all on public.promo_videos;
create policy admin_all on public.promo_videos for all using (is_admin()) with check (is_admin());

-- What the tablets read (no sign-in): the playlist in order, nothing else.
create or replace function public.promo_playlist()
 returns jsonb language sql stable security definer set search_path to 'public'
as $$ select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'url', url, 'title', title) order by ord, created_at), '[]'::jsonb) from promo_videos $$;
revoke all on function public.promo_playlist() from public;
grant execute on function public.promo_playlist() to anon, authenticated;
