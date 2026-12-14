-- A group's admin-added home links (extra_links with by='admin') show as tiles for that group
-- even when the profile already has the same link hidden (allowed only). Other links keep the old rule.
CREATE OR REPLACE FUNCTION public.merge_links(base jsonb, extra jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $function$
  with adm as (
    select distinct link_key(x->>'url') k from jsonb_array_elements(coalesce(extra, '[]'::jsonb)) x
    where x->>'by' = 'admin' and coalesce((x->>'show')::boolean, true)
  ),
  b as (
    select coalesce(jsonb_agg(case when jsonb_typeof(e) = 'object' and link_key(e->>'url') in (select k from adm)
                                   then e || jsonb_build_object('show', true) else e end order by o), '[]'::jsonb) j
    from jsonb_array_elements(coalesce(base, '[]'::jsonb)) with ordinality t(e, o)
  )
  select b.j || coalesce((select jsonb_agg(x) from jsonb_array_elements(coalesce(extra, '[]'::jsonb)) x
     where not exists (select 1 from jsonb_array_elements(coalesce(base, '[]'::jsonb)) bb where link_key(bb->>'url') = link_key(x->>'url'))), '[]'::jsonb)
  from b
$function$;
