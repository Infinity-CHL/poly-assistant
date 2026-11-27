-- Local fixtures. All schedule records below belong to the demo source.
insert into public.data_sources (code, name, source_type)
values ('poly-assistant-demo', 'ДЕМО · Poly Assistant', 'demo_seed')
on conflict (code) do nothing;

insert into public.academic_groups (code)
values ('DEMO-001')
on conflict (code) do nothing;

insert into public.academic_subgroups (group_id, code)
select id, 'ДЕМО-1'
from public.academic_groups
where code = 'DEMO-001'
on conflict (group_id, code) do nothing;

insert into public.subjects (name)
values ('ДЕМО · Введение в университетскую жизнь')
on conflict (name) do nothing;

with fixture (fingerprint, starts_at, ends_at, audience) as (
  values
    ('demo-group-lesson', '2030-09-02 09:00+03'::timestamptz,
      '2030-09-02 10:30+03'::timestamptz, 'group'::public.lesson_audience),
    ('demo-subgroup-lesson', '2030-09-02 10:40+03'::timestamptz,
      '2030-09-02 12:10+03'::timestamptz, 'subgroups'::public.lesson_audience)
)
insert into public.schedule_lessons (
  data_source_id, group_id, subject_id, location_label, source_fingerprint,
  starts_at, ends_at, audience, published_at
)
select
  source.id, academic_group.id, subject.id, 'ДЕМО · Учебная аудитория',
  fixture.fingerprint, fixture.starts_at, fixture.ends_at, fixture.audience, now()
from fixture
cross join public.data_sources as source
cross join public.academic_groups as academic_group
cross join public.subjects as subject
where source.code = 'poly-assistant-demo' and source.is_demo
  and academic_group.code = 'DEMO-001'
  and subject.name = 'ДЕМО · Введение в университетскую жизнь'
on conflict (data_source_id, group_id, source_fingerprint)
where external_id is null and source_fingerprint is not null
do nothing;

insert into public.schedule_lesson_subgroups (lesson_id, group_id, subgroup_id)
select lesson.id, lesson.group_id, subgroup.id
from public.schedule_lessons as lesson
join public.data_sources as source on source.id = lesson.data_source_id
join public.academic_groups as academic_group on academic_group.id = lesson.group_id
join public.academic_subgroups as subgroup on subgroup.group_id = academic_group.id
where source.code = 'poly-assistant-demo' and source.is_demo
  and academic_group.code = 'DEMO-001'
  and lesson.source_fingerprint = 'demo-subgroup-lesson'
  and lesson.audience = 'subgroups'
  and subgroup.code = 'ДЕМО-1'
on conflict (lesson_id, subgroup_id) do nothing;
