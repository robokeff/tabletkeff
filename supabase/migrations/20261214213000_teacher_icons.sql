-- Teacher page "שידור" list and the admin lesson picker: send each link's icon (same rule as the tablets).
do $$
declare d text;
begin
  select pg_get_functiondef(p.oid) into d from pg_proc p where p.proname = 'teacher_get' and p.pronamespace = 'public'::regnamespace;
  d := replace(d,
    $a$(select jsonb_agg(jsonb_build_object('title', l->>'title', 'url', l->>'url')) from jsonb_array_elements(coalesce(p.links,'[]')) l where coalesce((l->>'show')::boolean, true))$a$,
    $a$(select jsonb_agg(jsonb_build_object('title', l->>'title', 'url', l->>'url', 'icon', l->>'icon')) from jsonb_array_elements(links_with_icons((select coalesce(jsonb_agg(x), '[]'::jsonb) from jsonb_array_elements(coalesce(p.links,'[]')) x where coalesce((x->>'show')::boolean, true)))) l)$a$);
  if position('links_with_icons((select coalesce(jsonb_agg(x)' in d) = 0 then raise exception 'teacher_get: links pattern not found'; end if;
  execute d;
end $$;
