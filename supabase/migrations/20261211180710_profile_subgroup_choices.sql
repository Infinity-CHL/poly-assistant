-- Seed selectable codes only. No student is assigned a subgroup by this migration.
insert into public.academic_subgroups (group_id, code)
select academic_group.id, choice.code
from public.academic_groups as academic_group
cross join (values ('1'), ('2')) as choice(code)
where academic_group.code !~* '^(DEMO|FIXTURE)-'
  and not exists (
    select 1
    from public.academic_subgroups as existing
    where existing.group_id = academic_group.id
      and btrim(existing.code) ~* ('^((п[[:space:]]*/[[:space:]]*г|подгруппа|subgroup)[[:space:]]*(№[[:space:]]*)?)?' || choice.code || '$')
  )
on conflict (group_id, code) do nothing;
