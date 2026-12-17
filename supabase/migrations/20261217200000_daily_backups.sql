-- Daily backup of all settings and assignments to the private storage bucket "backups".
-- The work is done by the edge function daily-backup; this sets up the bucket, admin-only access and the nightly job.

-- 1. private bucket (not public)
insert into storage.buckets (id, name, public) values ('backups', 'backups', false)
on conflict (id) do update set public = false;

-- 2. only the admin can list / download / delete backup files from the panel
drop policy if exists backups_admin_select on storage.objects;
create policy backups_admin_select on storage.objects for select to authenticated using (bucket_id = 'backups' and public.is_admin());
drop policy if exists backups_admin_delete on storage.objects;
create policy backups_admin_delete on storage.objects for delete to authenticated using (bucket_id = 'backups' and public.is_admin());

-- 3. secret for the nightly job, kept only in Vault; the function checks it with backup_cron_ok (service role only)
select vault.create_secret(encode(extensions.gen_random_bytes(24), 'hex'), 'backup_cron_secret')
where not exists (select 1 from vault.secrets where name = 'backup_cron_secret');
create or replace function public.backup_cron_ok(p text) returns boolean
language sql security definer set search_path = public as $f$
  select coalesce(p <> '' and p = (select decrypted_secret from vault.decrypted_secrets where name = 'backup_cron_secret'), false)
$f$;
revoke all on function public.backup_cron_ok(text) from public, anon, authenticated;
grant execute on function public.backup_cron_ok(text) to service_role;

-- 4. nightly at 01:00 UTC (03:00 in Israel in winter, 04:00 in summer).
select cron.unschedule('tabletkeff-backup') where exists (select 1 from cron.job where jobname = 'tabletkeff-backup');
select cron.schedule('tabletkeff-backup', '0 1 * * *', $$
  select net.http_post(
    url := 'https://ewsmzimfccmnxpfjyoor.supabase.co/functions/v1/daily-backup',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-backup-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'backup_cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000)
$$);
