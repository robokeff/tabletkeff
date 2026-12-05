-- brands (imported from Scalefusion) and brand in device_sync; see Supabase migration "brands"
create table if not exists public.brands (
  id uuid primary key default gen_random_uuid(),
  name text not null, title text,
  header_color text not null default '#1E2B3E', text_color text not null default '#FFFFFF',
  wallpaper_url text, logo_url text, created_at timestamptz not null default now()
);
