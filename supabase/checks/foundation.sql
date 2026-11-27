-- Run on a local migrated database with seed.sql loaded, as the database owner.
-- The synthetic users and records created here are rolled back.
begin;

set local role supabase_auth_admin;
insert into auth.users (id, email) values
  ('b1111111-1111-4111-8111-111111111111', 'foundation-alfa@example.invalid'),
  ('b2222222-2222-4222-8222-222222222222', 'foundation-beta@example.invalid');
reset role;

insert into public.academic_groups (id, code) values
  ('b3333333-3333-4333-8333-333333333333', 'RLS-CHECK'),
  ('b4444444-4444-4444-8444-444444444444', 'RLS-CHECK-OTHER');
insert into public.academic_subgroups (id, group_id, code) values
  ('b5555555-5555-4555-8555-555555555555', 'b4444444-4444-4444-8444-444444444444', '1');
insert into public.data_sources (id, code, name, source_type) values
  ('b6666666-6666-4666-8666-666666666666', 'rls-check-source', 'Synthetic test source', 'university_schedule');
insert into public.subjects (id, name) values
  ('b7777777-7777-4777-8777-777777777777', 'Synthetic test subject');
insert into public.schedule_lessons (
  id, data_source_id, group_id, subject_id, external_id_scope, external_id,
  starts_at, ends_at, audience, published_at, status
)
select
  id, 'b6666666-6666-4666-8666-666666666666', 'b3333333-3333-4333-8333-333333333333',
  'b7777777-7777-4777-8777-777777777777', 'test', external_id,
  '2030-09-02 09:00+03', '2030-09-02 10:30+03', 'subgroups', published_at, status
from (values
  ('b8888888-8888-4888-8888-888888888888'::uuid, 'published', now(), 'cancelled'::public.lesson_status),
  ('b9999999-9999-4999-8999-999999999999'::uuid, 'draft', null, 'scheduled'::public.lesson_status),
  ('baaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid, 'withdrawn', now(), 'withdrawn'::public.lesson_status)
) as fixture (id, external_id, published_at, status);

insert into public.document_categories (id, slug, name) values
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'rls-check-category', 'Synthetic test category');
insert into public.documents (category_id, slug, title, content, published_at) values
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'rls-check-published', 'Published', 'Synthetic document', now()),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'rls-check-draft', 'Draft', 'Synthetic document', null);

insert into public.notifications (owner_id, title, body) values
  ('b1111111-1111-4111-8111-111111111111', 'Own notification', 'Synthetic message'),
  ('b2222222-2222-4222-8222-222222222222', 'Other notification', 'Synthetic message');
insert into public.chats (id, owner_id, title) values
  ('bccccccc-cccc-4ccc-8ccc-cccccccccccc', 'b1111111-1111-4111-8111-111111111111', 'Own chat'),
  ('bddddddd-dddd-4ddd-8ddd-dddddddddddd', 'b2222222-2222-4222-8222-222222222222', 'Other chat');
insert into public.chat_messages (chat_id, role, content) values
  ('bddddddd-dddd-4ddd-8ddd-dddddddddddd', 'assistant', 'Other answer');

do $$
begin
  begin
    insert into public.schedule_lessons (
      data_source_id, group_id, subject_id, external_id_scope, external_id, starts_at, ends_at
    ) values (
      'b6666666-6666-4666-8666-666666666666', 'b3333333-3333-4333-8333-333333333333',
      'b7777777-7777-4777-8777-777777777777', 'test', 'published',
      '2030-09-02 10:40+03', '2030-09-02 12:10+03'
    );
    raise exception 'Duplicate external ID accepted';
  exception when unique_violation then null;
  end;

  begin
    insert into public.schedule_lesson_subgroups (lesson_id, group_id, subgroup_id) values (
      'b8888888-8888-4888-8888-888888888888', 'b3333333-3333-4333-8333-333333333333',
      'b5555555-5555-4555-8555-555555555555'
    );
    raise exception 'Cross-group lesson subgroup accepted';
  exception when foreign_key_violation then null;
  end;
end;
$$;

set local role anon;

do $$
begin
  if (select count(*) from public.documents where slug like 'rls-check-%') <> 1 then
    raise exception 'Anonymous document publication boundary failed';
  end if;

  begin
    perform id from public.profiles;
    raise exception 'Anonymous personal read allowed';
  exception when insufficient_privilege then null;
  end;

  begin
    perform id from public.official_schedule;
    raise exception 'Anonymous schedule read allowed';
  exception when insufficient_privilege then null;
  end;
end;
$$;

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"b1111111-1111-4111-8111-111111111111","role":"authenticated"}';

do $$
begin
  if (select count(*) from public.profiles) <> 1 then
    raise exception 'Profile trigger or profile isolation failed';
  end if;

  update public.profiles set display_name = 'Student Alfa';
  if not found then
    raise exception 'Owner could not update profile';
  end if;

  begin
    update public.profiles
    set subgroup_id = 'b5555555-5555-4555-8555-555555555555',
        group_id = 'b3333333-3333-4333-8333-333333333333';
    raise exception 'Cross-group profile subgroup accepted';
  exception when foreign_key_violation then null;
  end;

  insert into public.tasks (title) values ('Own task');
  update public.tasks set status = 'completed' where title = 'Own task';
  if (select count(*) from public.tasks where title = 'Own task' and status = 'completed') <> 1 then
    raise exception 'Owner could not create and complete a task';
  end if;

  begin
    insert into public.tasks (title, owner_id)
    values ('Forged owner', 'b2222222-2222-4222-8222-222222222222');
    raise exception 'Owner ID could be forged';
  exception when insufficient_privilege then null;
  end;

  update public.notifications set read_at = now();
  if (select count(*) from public.notifications where read_at is not null) <> 1 then
    raise exception 'Notification ownership policy failed';
  end if;
  begin
    update public.notifications set title = 'Forged notification';
    raise exception 'Client could edit notification title';
  exception when insufficient_privilege then null;
  end;

  insert into public.chat_messages (chat_id, content)
  values ('bccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Owner question');
  if (select count(*) from public.chat_messages) <> 1 then
    raise exception 'Message visibility boundary failed';
  end if;
  begin
    insert into public.chat_messages (chat_id, content)
    values ('bddddddd-dddd-4ddd-8ddd-dddddddddddd', 'Foreign chat');
    raise exception 'Client could write in a foreign chat';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.chat_messages (chat_id, role, content)
    values ('bccccccc-cccc-4ccc-8ccc-cccccccccccc', 'assistant', 'Forged answer');
    raise exception 'Client could impersonate the assistant';
  exception when insufficient_privilege then null;
  end;

  if (select count(*) from public.official_schedule
      where group_id = 'b3333333-3333-4333-8333-333333333333') <> 1
    or (select count(*) from public.official_schedule where status = 'cancelled' and not is_demo) <> 1
    or exists (select 1 from public.official_schedule where is_demo)
    or (select count(*) from public.demo_schedule
      where group_id = (select id from public.academic_groups where code = 'DEMO-001')) <> 2
    or exists (select 1 from public.demo_schedule where not is_demo) then
    raise exception 'Schedule publication or demo boundary failed';
  end if;

  begin
    update public.schedule_lessons set status = 'cancelled';
    raise exception 'Client could modify schedule';
  exception when insufficient_privilege then null;
  end;
  begin
    perform id from public.sync_logs;
    raise exception 'Client could read private sync logs';
  exception when insufficient_privilege then null;
  end;
end;
$$;

set local request.jwt.claims = '{"sub":"b2222222-2222-4222-8222-222222222222","role":"authenticated"}';

do $$
begin
  if exists (select 1 from public.tasks where title = 'Own task')
    or exists (select 1 from public.profiles where display_name = 'Student Alfa')
    or exists (select 1 from public.chat_messages where content = 'Owner question')
    or exists (select 1 from public.notifications where title = 'Other notification' and read_at is not null)
  then
    raise exception 'Data visible or writable across student accounts';
  end if;

  delete from public.chats where id = 'bccccccc-cccc-4ccc-8ccc-cccccccccccc';
  if found then
    raise exception 'Client could delete a foreign chat';
  end if;
end;
$$;

reset role;
set constraints all immediate;
rollback;
