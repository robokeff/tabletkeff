-- Manual order of the profiles list in the admin panel (kept apart from profiles so tablets are not touched)
create table if not exists public.profile_order (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  pos int not null
);
alter table public.profile_order enable row level security;
drop policy if exists admin_all on public.profile_order;
create policy admin_all on public.profile_order for all using (is_admin()) with check (is_admin());
revoke all on public.profile_order from anon;
grant select, insert, update, delete on public.profile_order to authenticated;
