import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'

test('task priority and notifications are isolated, generated once, and owned by the session', async () => {
  const db = await PGlite.create()
  const owner = '00000000-0000-4000-8000-000000000001'
  const other = '00000000-0000-4000-8000-000000000002'
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create role supabase_auth_admin;
      create schema auth; create table auth.users (id uuid primary key);
      grant usage on schema auth to authenticated;
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
    `)
    for (const name of [
      '20261127180000_catalog_and_schedule.sql',
      '20261127180100_student_data.sql',
      '20261127180200_schedule_synchronization.sql',
      '20261127180300_knowledge_base.sql',
      '20261128100000_student_workflows.sql',
    ]) {
      await db.exec(
        await readFile(
          new URL('../../supabase/migrations/' + name, import.meta.url),
          'utf8',
        ),
      )
    }
    await db.exec(
      "insert into auth.users values ('" + owner + "'),('" + other + "')",
    )
    await db.exec('set role anon')
    await assert.rejects(
      db.query('select public.refresh_student_notifications()'),
      { code: '42501' },
    )
    await db.exec('reset role')
    await db.exec(
      "set request.jwt.claim.sub = '" + owner + "'; set role authenticated",
    )
    await db.exec(`insert into public.tasks (title,due_at,priority)
      values ('Скоро', now() + interval '1 hour', 'high'), ('Просрочена', now() - interval '1 hour', 'low')`)
    await db.exec('reset role')
    for (const name of [
      '20261212202212_task_write_validation.sql',
      '20261212202827_notification_dismissal.sql',
    ]) await db.exec(await readFile(new URL('../../supabase/migrations/' + name, import.meta.url), 'utf8'))
    await db.exec('set role authenticated')
    await assert.rejects(db.query("insert into public.tasks (title,due_at) values ('Новое задание', statement_timestamp() - interval '1 minute')"), { message: 'task_deadline_past' })
    await assert.rejects(db.query('insert into public.tasks (title) values ($1)', ['\u200b\u2060\u0007']), { message: 'task_title_required' })
    await db.query("update public.tasks set priority = 'high', due_at = due_at where title = 'Просрочена'")
    await assert.rejects(db.query("update public.tasks set due_at = now() - interval '2 hours' where title = 'Просрочена'"), { message: 'task_deadline_past' })
    await db.query("insert into public.tasks (title) values ('👩‍🔬 相機')")
    await assert.rejects(
      db.query(
        "insert into public.tasks (title, priority) values ('Некорректно', 'urgent')",
      ),
      { code: '23514' },
    )
    await assert.rejects(
      db.query("update public.tasks set owner_id = '" + other + "'"),
      { code: '42501' },
    )
    assert.deepEqual(
      (await db.query('select public.refresh_student_notifications() as n'))
        .rows,
      [{ n: 2 }],
    )
    assert.deepEqual(
      (await db.query('select public.refresh_student_notifications() as n'))
        .rows,
      [{ n: 0 }],
    )
    assert.deepEqual(
      (
        await db.query(
          'update public.notifications set read_at = now() where read_at is null returning title',
        )
      ).rows.length,
      2,
    )
    await assert.rejects(
      db.query(
        "insert into public.notifications (owner_id,title,body) values ('" +
          owner +
          "','X','Y')",
      ),
      { code: '42501' },
    )
    await db.exec(
      "reset role; set request.jwt.claim.sub = '" +
        other +
        "'; set role authenticated",
    )
    assert.deepEqual(
      (await db.query('select title from public.tasks')).rows,
      [],
    )
    assert.deepEqual(
      (await db.query('select title from public.notifications')).rows,
      [],
    )
    assert.deepEqual(
      (
        await db.query(
          'update public.notifications set read_at = null returning id',
        )
      ).rows,
      [],
    )
    assert.deepEqual(
      (await db.query('select public.refresh_student_notifications() as n'))
        .rows,
      [{ n: 0 }],
    )
    await db.exec('reset role')
    await db.exec(`
      insert into public.academic_groups (code) values ('TEST-LOCAL');
      update public.profiles set group_id=(select id from public.academic_groups where code='TEST-LOCAL') where id='${owner}';
      insert into public.data_sources (code,name,source_type) values ('test-local','Локальный тест','university_schedule');
      insert into public.subjects (name) values ('Локальная дисциплина');
      insert into public.schedule_lessons (data_source_id,group_id,subject_id,starts_at,ends_at,source_fingerprint,published_at)
        select source.id, grp.id, subject.id, now()+interval '1 day', now()+interval '25 hours', 'test-local', now()
        from public.data_sources source cross join public.academic_groups grp cross join public.subjects subject;
      insert into public.sync_logs (data_source_id,group_id,scope_key,period_start,period_end,started_at,finished_at,outcome)
        select data_source_id,group_id,'regular',current_date,current_date+7,now(),now(),'succeeded' from public.schedule_lessons;
      insert into public.schedule_lesson_changes (lesson_id,sync_log_id,data_source_id,group_id,kind,previous_values,new_values)
        select lesson.id,run.id,lesson.data_source_id,lesson.group_id,kind::public.lesson_change_kind,'{}','{}'
        from public.schedule_lessons lesson cross join public.sync_logs run cross join (values ('rescheduled'),('source_missing')) event(kind);
    `)
    await db.exec(
      "set request.jwt.claim.sub = '" + owner + "'; set role authenticated",
    )
    assert.deepEqual(
      (await db.query('select public.refresh_student_notifications() as n'))
        .rows,
      [{ n: 1 }],
    )
    assert.deepEqual(
      (await db.query('select public.refresh_student_notifications() as n'))
        .rows,
      [{ n: 0 }],
    )
    assert.deepEqual(
      (
        await db.query(
          "select title from public.notifications where dedupe_key like 'lesson:%'",
        )
      ).rows,
      [{ title: 'Занятие перенесено' }],
    )
    await db.exec("update public.notifications set dismissed_at = now() where dedupe_key like 'lesson:%'")
    assert.equal((await db.query("select id from public.notifications where dismissed_at is null and dedupe_key like 'lesson:%'")).rows.length, 0)
    assert.equal((await db.query("select id from public.notifications where dismissed_at is not null")).rows.length, 1)
    assert.deepEqual((await db.query('select public.refresh_student_notifications() as n')).rows, [{ n: 0 }])
    await db.exec(
      "reset role; set request.jwt.claim.sub = '" +
        other +
        "'; set role authenticated",
    )
    assert.deepEqual(
      (await db.query('select public.refresh_student_notifications() as n'))
        .rows,
      [{ n: 0 }],
    )
  } finally {
    await db.close()
  }
})
