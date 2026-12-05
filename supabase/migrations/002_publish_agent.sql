-- lets GitHub Actions announce a new agent version (token kept as a GitHub secret)
alter table public.settings_global add column publish_token text not null default encode(extensions.gen_random_bytes(24),'hex');

create or replace function public.publish_agent(p_token text, p_version int, p_url text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_token is null or p_token <> (select publish_token from settings_global where id = 1) then
    raise exception 'bad token';
  end if;
  update settings_global set agent_version_code = p_version, agent_apk_url = p_url where id = 1;
  insert into audit_log (user_id, action, details) values (null, 'agent_published', jsonb_build_object('version', p_version, 'url', p_url));
end $$;
revoke all on function public.publish_agent(text, int, text) from public;
grant execute on function public.publish_agent(text, int, text) to anon;
