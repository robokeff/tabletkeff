-- The panel shows home-screen links only from the profile, so links added on a group must never override it.
CREATE OR REPLACE FUNCTION public.merge_links(base jsonb, extra jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $function$
  select coalesce(base,'[]'::jsonb) || coalesce((select jsonb_agg(x) from jsonb_array_elements(coalesce(extra,'[]'::jsonb)) x
     where not exists (select 1 from jsonb_array_elements(coalesce(base,'[]'::jsonb)) bb where link_key(bb->>'url')=link_key(x->>'url'))),'[]'::jsonb)
$function$;
-- remove the admin game links put on group "בדיקה"; the 6 main game pages stay on its home screen through profile tab12
update groups set extra_links = coalesce((select jsonb_agg(x order by o) from jsonb_array_elements(extra_links) with ordinality t(x,o) where coalesce(x->>'by','') <> 'admin'),'[]'::jsonb)
 where id='830a9ffd-d5e1-4748-a200-2292ecd956ee';
