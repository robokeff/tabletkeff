-- columns added for the one-time import from Scalefusion (links, groups, profiles)
alter table public.groups add column active boolean not null default true,
  add column sf_id text unique, add column notes text;
alter table public.library add column show_default boolean not null default true,
  add column sf_id text unique;
alter table public.profiles add column sf_id text unique;
-- the temporary import function and token were removed after the import
