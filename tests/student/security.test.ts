import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { initializeStorage } from '../fixtures/supabase-storage.ts'
import { initializeIdentities } from '../fixtures/supabase-identities.ts'

test('all migrations preserve RLS, RPC privileges and isolation of two students', async () => {
  const db = await PGlite.create()
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role authenticator;
      create role service_role bypassrls;
      create role supabase_auth_admin;
      create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      grant usage on schema auth to anon, authenticated;
    `)
    await initializeStorage(db)
    await initializeIdentities(db)
    const directory = new URL('../../supabase/migrations/', import.meta.url)
    for (const file of (await readdir(directory))
      .filter((name) => name.endsWith('.sql'))
      .sort())
      await db.exec(await readFile(new URL(file, directory), 'utf8'))

    const catalog = await db.query<{
      name: string
      kind: string
      rls: boolean
      options: string[] | null
    }>(`
      select n.nspname || '.' || c.relname as name, c.relkind::text as kind,
        c.relrowsecurity as rls, c.reloptions as options
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname in ('public', 'app_private') and c.relkind in ('r', 'v')
      order by name
    `)
    assert.ok(catalog.rows.some(({ name }) => name === 'public.chats'))
    assert.ok(
      catalog.rows.some(({ name }) => name === 'public.schedule_calendar'),
    )
    for (const { name, kind, rls, options } of catalog.rows)
      assert.ok(
        kind === 'r' ? rls : options?.includes('security_invoker=true'),
        name,
      )

    const functions = await db.query<{
      name: string
      settings: string[] | null
      anon: boolean
      member: boolean
      service: boolean
    }>(`
      select p.proname as name, p.proconfig as settings,
        has_function_privilege('anon', p.oid, 'execute') as anon,
        has_function_privilege('authenticated', p.oid, 'execute') as member,
        has_function_privilege('service_role', p.oid, 'execute') as service
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'app_private') and p.prosecdef
    `)
    const serviceOnly = new Set([
      'decide_assistant_task_action',
      'decide_assistant_task_action_v2',
      'begin_assistant_turn',
      'finish_assistant_turn',
      'get_assistant_quota',
      'get_guest_assistant_quota',
      'begin_assistant_model',
      'finish_assistant_turn_with_usage',
      'record_assistant_api_timing',
    ])
    assert.ok(functions.rows.some(({ name }) => serviceOnly.has(name)))
    for (const { name, settings, anon, member, service } of functions.rows) {
      assert.ok(
        settings?.some((value) =>
          ['search_path=""', 'search_path='].includes(value),
        ),
        name,
      )
      assert.equal(anon, false, name)
      assert.equal(
        member,
        [
          'initialize_guest_demo',
          'guest_session_active',
          'refresh_student_notifications',
          'get_admin_dashboard',
          'get_curator_groups',
          'get_curator_group_day',
          'set_curator_assignment',
          'get_admin_curator_assignments',
          'get_admin_assignment_log',
          'get_admin_product_metrics',
          'record_product_activity',
          'submit_product_feedback',
          'get_admin_feedback',
          'review_product_feedback',
          'get_group_drafts',
          'get_admin_operations',
          'get_admin_knowledge_draft',
          'save_admin_knowledge_draft',
          'save_group_draft',
          'save_push_device',
          'get_push_topics',
          'remove_push_device',
          'pioneer_stats',
          'acknowledge_pioneer',
          'select_profile_badge',
        ].includes(name),
        name,
      )
      assert.equal(service, serviceOnly.has(name), name)
    }

    const a = '11111111-1111-4111-8111-111111111111'
    const b = '22222222-2222-4222-8222-222222222222'
    for (const owner of [a, b]) {
      await db.query('insert into auth.users(id) values ($1)', [owner])
      await db.query(
        "update public.profiles set display_name = 'Student' where id = $1",
        [owner],
      )
      await db.query(
        "insert into public.tasks(owner_id,title) values ($1,'Task')",
        [owner],
      )
      await db.query(
        "insert into public.notifications(owner_id,title,body) values ($1,'Notice','Message')",
        [owner],
      )
      await db.query(
        "insert into public.chats(id,owner_id,title) values ($1,$1,'Chat')",
        [owner],
      )
      await db.query(
        "insert into public.chat_messages(chat_id,content) values ($1,'Fixture')",
        [owner],
      )
    }
    const surfaces = [
      {
        table: 'profiles',
        ownerColumn: 'id',
        patch: "display_name = 'New name'",
        deletable: false,
      },
      {
        table: 'tasks',
        ownerColumn: 'owner_id',
        patch: "title = 'New title'",
        deletable: true,
      },
      {
        table: 'notifications',
        ownerColumn: 'owner_id',
        patch: 'read_at = now()',
        deletable: false,
      },
      {
        table: 'chats',
        ownerColumn: 'owner_id',
        patch: "title = 'New title'",
        deletable: true,
      },
      {
        table: 'chat_messages',
        ownerColumn: 'chat_id',
        patch: "content = 'New content'",
        deletable: false,
      },
    ]
    await db.exec('set role authenticated')
    for (const [owner, other] of [
      [a, b],
      [b, a],
    ]) {
      await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
        owner,
      ])
      for (const { table, ownerColumn, patch, deletable } of surfaces) {
        const relation = 'public.' + table
        assert.deepEqual(
          (
            await db.query(
              'select ' + ownerColumn + ' as owner from ' + relation,
            )
          ).rows,
          [{ owner }],
          table,
        )
        if (table !== 'chat_messages') {
          const update =
            'update ' +
            relation +
            ' set ' +
            patch +
            ' where ' +
            ownerColumn +
            ' = $1 returning ' +
            ownerColumn
          assert.equal((await db.query(update, [other])).rows.length, 0, table)
          assert.equal((await db.query(update, [owner])).rows.length, 1, table)
        }
        if (deletable)
          assert.equal(
            (
              await db.query(
                'delete from ' +
                  relation +
                  ' where ' +
                  ownerColumn +
                  ' = $1 returning ' +
                  ownerColumn,
                [other],
              )
            ).rows.length,
            0,
            table,
          )
      }
    }
    const writes = await db.query<{ allowed: boolean }>(
      "select has_any_column_privilege('authenticated','public.chat_messages','insert') as allowed",
    )
    assert.deepEqual(writes.rows, [{ allowed: false }])
    const dashboard =
      "select public.get_admin_dashboard('', 'student', 0) as data"
    await assert.rejects(db.query(dashboard), /admin_access_required/)
    await assert.rejects(
      db.query('select * from public.get_group_drafts($1)', [a]),
      /group_staff_access_required/,
    )
    await assert.rejects(
      db.query("insert into app_private.staff_roles values ($1,'admin')", [b]),
      /permission denied/,
    )
    await db.exec('reset role')
    await db.query("insert into app_private.staff_roles values ($1,'admin')", [
      a,
    ])
    await db.exec('set role authenticated')
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [a])
    const result = await db.query<{
      data: { users: number; accounts: Record<string, unknown>[] }
    }>(dashboard)
    assert.equal(result.rows[0]?.data.users, 2)
    const operations = 'select public.get_admin_operations() as data'
    assert.deepEqual((await db.query(operations)).rows, [
      { data: { sync: [], knowledge: [], usage: [] } },
    ])
    assert.deepEqual(result.rows[0]?.data.accounts, [
      { id: b, display_name: 'New name', group_code: null, role: 'student' },
    ])
    await assert.rejects(
      db.query("select public.get_admin_dashboard('', 'student', -1)"),
      /invalid_admin_filter/,
    )
    assert.deepEqual(
      (await db.query('select owner_id from public.chats')).rows,
      [{ owner_id: a }],
    )
    assert.deepEqual(
      (await db.query('select owner_id from public.tasks')).rows,
      [{ owner_id: a }],
    )
    const groupA = '33333333-3333-4333-8333-333333333333'
    const groupB = '44444444-4444-4444-8444-444444444444'
    await assert.rejects(
      db.query('select * from public.get_curator_groups()'),
      /curator_access_required/,
    )
    await db.exec('reset role')
    await db.query(
      "insert into public.academic_groups (id,code) values ($1,'261-322'),($2,'262-611')",
      [groupA, groupB],
    )
    const subgroupMigration = await readFile(new URL('20261211180710_profile_subgroup_choices.sql', directory), 'utf8')
    await db.query("insert into public.academic_subgroups (group_id,code) values ($1,'п/г 1')", [groupA])
    await db.exec(subgroupMigration)
    await db.exec(subgroupMigration)
    const groups = await db.query<{ id: string; group_id: string; code: string }>(
      'select id,group_id,code from public.academic_subgroups order by group_id,code',
    )
    assert.deepEqual(groups.rows.map(({ code }) => code), ['2', 'п/г 1', '1', '2'])
    const ownSubgroup = groups.rows.find(({ group_id, code }) => group_id === groupA && code === '2')
    const foreignSubgroup = groups.rows.find(({ group_id }) => group_id === groupB)
    assert(ownSubgroup && foreignSubgroup)
    await db.exec('set role authenticated')
    const setSubgroup = 'update public.profiles set group_id=$2,subgroup_id=$3 where id=$1 returning subgroup_id'
    assert.deepEqual((await db.query(setSubgroup, [a, groupA, ownSubgroup.id])).rows, [{ subgroup_id: ownSubgroup.id }])
    assert.deepEqual((await db.query(setSubgroup, [b, groupB, foreignSubgroup.id])).rows, [])
    await assert.rejects(db.query(setSubgroup, [a, groupA, foreignSubgroup.id]), { code: '23503' })
    assert.deepEqual((await db.query(setSubgroup, [a, null, null])).rows, [{ subgroup_id: null }])
    const requestId = '77777777-7777-4777-8777-777777777777'
    const assignment = 'select public.set_curator_assignment($1,$2,$3,$4)'
    const assignedGroups =
      'select * from public.get_admin_curator_assignments($1)'
    const journal =
      'select group_code,assigned from public.get_admin_assignment_log()'
    await db.query("select public.record_product_activity('schedule')")
    await db.query("select public.record_product_activity('schedule')")
    const metrics = 'select public.get_admin_product_metrics() as data'
    await assert.rejects(
      db.query('select public.record_assistant_api_timing(123)'),
      /permission denied/,
    )
    await db.exec('reset role; set role service_role')
    await db.query(
      'select public.record_assistant_api_timing(100), public.record_assistant_api_timing(200)',
    )
    await db.exec('reset role; set role authenticated')
    const aggregates = await db.query<{ data: Record<string, unknown> }>(
      metrics,
    )
    assert.equal(aggregates.rows[0]?.data.dailyActive, 1)
    assert.equal(aggregates.rows[0]?.data.apiAverageMs, 150)
    assert.equal(aggregates.rows[0]?.data.scheduleUsers, 1)
    await assert.rejects(
      db.query("select public.record_product_activity('unknown')"),
      /invalid_product_surface/,
    )
    await db.query(assignment, [requestId, b, groupA, true])
    await db.query(assignment, [requestId, b, groupA, true])
    await assert.rejects(
      db.query(assignment, [requestId, b, groupB, true]),
      /invalid_curator_assignment/,
    )
    await assert.rejects(
      db.query(assignment, [requestId, a, groupB, true]),
      /invalid_curator_assignment/,
    )
    assert.deepEqual((await db.query(journal)).rows, [
      { group_code: '261-322', assigned: true },
    ])
    assert.deepEqual((await db.query(assignedGroups, [b])).rows, [
      { id: groupA, code: '261-322' },
    ])
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [b])
    await assert.rejects(
      db.query(assignment, [requestId, b, groupB, true]),
      /admin_access_required/,
    )
    await assert.rejects(db.query(journal), /admin_access_required/)
    await assert.rejects(db.query(metrics), /admin_access_required/)
    await assert.rejects(db.query(operations), /admin_access_required/)
    const feedback = 'select public.submit_product_feedback($1,$2,$3,$4)'
    const feedbackId = 'ab111111-1111-4111-8111-111111111111'
    await db.query(feedback, [feedbackId, 'rating', 5, 'Тестовый отзыв'])
    await db.query(feedback, [feedbackId, 'rating', 5, 'Тестовый отзыв'])
    await assert.rejects(
      db.query(feedback, [feedbackId, 'rating', 6, null]),
      /invalid_feedback/,
    )
    for (const id of [
      'ab222222-2222-4222-8222-222222222222',
      'ab333333-3333-4333-8333-333333333333',
    ])
      await db.query(feedback, [id, 'idea', null, 'Тест'])
    await assert.rejects(
      db.query(feedback, [
        'ab444444-4444-4444-8444-444444444444',
        'bug',
        null,
        'Тест',
      ]),
      /feedback_daily_limit/,
    )
    const inbox = 'select public.get_admin_feedback() as data'
    await assert.rejects(db.query(inbox), /admin_access_required/)
    await assert.rejects(
      db.query('select public.review_product_feedback($1)', [feedbackId]),
      /admin_access_required/,
    )
    await assert.rejects(
      db.query('select * from app_private.product_activity'),
      /permission denied/,
    )
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [a])
    const received = await db.query<{
      data: {
        received: number
        rated: number
        items: Record<string, unknown>[]
      }
    }>(inbox)
    assert.equal(received.rows[0]?.data.received, 3)
    assert.equal(received.rows[0]?.data.rated, 1)
    assert.ok(
      received.rows[0]?.data.items.every((item) => !('owner_id' in item)),
    )
    await db.query('select public.review_product_feedback($1)', [feedbackId])
    assert.ok(
      (
        await db.query<{ data: { items: Record<string, unknown>[] } }>(inbox)
      ).rows[0]?.data.items.find((item) => item.id === feedbackId)?.reviewed_at,
    )
    await db.query(assignment, [
      '88888888-8888-4888-8888-888888888888',
      b,
      groupA,
      false,
    ])
    assert.deepEqual((await db.query(assignedGroups, [b])).rows, [])
    await db.exec('reset role')
    for (const [owner, group, name] of [
      [a, groupA, 'Альфа'],
      [b, groupB, 'Бета'],
    ]) {
      await db.query(
        'update public.profiles set group_id=$2,display_name=$3 where id=$1',
        [owner, group, name],
      )
      await db.query(
        "insert into app_private.staff_roles values ($1,'curator') on conflict(profile_id) do update set role = excluded.role",
        [owner],
      )
      await db.query('insert into app_private.curator_groups values ($1,$2)', [
        owner,
        group,
      ])
    }
    await db.exec('set role authenticated')
    const curatorDay =
      "select public.get_curator_group_day($1, date '2026-12-05') as data"
    const groupDraft = 'select public.save_group_draft($1,$2,$3,$4,$5,$6,$7)'
    const groupDrafts = 'select title,revision from public.get_group_drafts($1)'
    const draftId = 'c1111111-1111-4111-8111-111111111111'
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [a])
    const inputs = [
      groupA,
      draftId,
      0,
      'event',
      'Тестовое событие',
      'Черновик',
      '2026-12-10T09:00:00Z',
    ]
    await db.query(groupDraft, inputs)
    await db.query(groupDraft, inputs)
    assert.deepEqual((await db.query(groupDrafts, [groupA])).rows, [
      { title: 'Тестовое событие', revision: 1 },
    ])
    await assert.rejects(
      db.query(groupDraft, [
        ...inputs.slice(0, 4),
        'Другой текст',
        ...inputs.slice(5),
      ]),
      /draft_changed/,
    )
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [b])
    await assert.rejects(
      db.query(groupDrafts, [groupA]),
      /group_staff_access_required/,
    )
    await assert.rejects(
      db.query(groupDraft, inputs),
      /group_staff_access_required/,
    )
    assert.deepEqual((await db.query(groupDrafts, [groupB])).rows, [])
    for (const [owner, group, forbidden, code, name] of [
      [a, groupA, groupB, '261-322', 'Альфа'],
      [b, groupB, groupA, '262-611', 'Бета'],
    ]) {
      await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
        owner,
      ])
      assert.deepEqual(
        (await db.query('select * from public.get_curator_groups()')).rows,
        [{ id: group, code }],
      )
      await assert.rejects(
        db.query(curatorDay, [forbidden]),
        /curator_access_required/,
      )
      assert.deepEqual((await db.query(curatorDay, [group])).rows, [
        {
          data: {
            rosterSize: 1,
            students: [name],
            covered: false,
            lessons: [],
          },
        },
      ])
      assert.deepEqual(
        (await db.query('select owner_id from public.chats')).rows,
        [{ owner_id: owner }],
      )
      assert.deepEqual(
        (await db.query('select owner_id from public.tasks')).rows,
        [{ owner_id: owner }],
      )
      await assert.rejects(db.query(dashboard), /admin_access_required/)
    }
    const endpoint = 'https://fcm.googleapis.com/fcm/send/fixture-device'
    const savePush = 'select public.save_push_device($1,$2,$3,$4,$5)'
    const pushArgs = [b, endpoint, 'A'.repeat(87), 'B'.repeat(22), ['tasks']]
    await db.query(savePush, pushArgs)
    await assert.rejects(
      db.query(savePush, [a, ...pushArgs.slice(1)]),
      /push_device_access_required/,
    )
    await assert.rejects(
      db.query(savePush, [
        b,
        'https://not-supported.invalid/fcm/send/device',
        ...pushArgs.slice(2),
      ]),
      /check constraint/,
    )
    await assert.rejects(
      db.query('select * from app_private.push_devices'),
      /permission denied/,
    )
    const getTopics = 'select public.get_push_topics($1) as topics'
    const removePush = 'select public.remove_push_device($1,$2)'
    assert.deepEqual((await db.query(getTopics, [endpoint])).rows, [
      { topics: ['tasks'] },
    ])
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [a])
    assert.deepEqual((await db.query(getTopics, [endpoint])).rows, [
      { topics: null },
    ])
    await assert.rejects(
      db.query(savePush, [a, ...pushArgs.slice(1)]),
      /push_device_access_required/,
    )
    await db.query(removePush, [a, endpoint])
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [b])
    assert.deepEqual((await db.query(getTopics, [endpoint])).rows, [
      { topics: ['tasks'] },
    ])
    await db.query(removePush, [b, endpoint])
    assert.deepEqual((await db.query(getTopics, [endpoint])).rows, [
      { topics: null },
    ])
    await db.exec('reset role; set role anon')
    await assert.rejects(db.query(getTopics, [endpoint]), /permission denied/)
    await assert.rejects(
      db.query('select * from public.get_curator_groups()'),
      /permission denied/,
    )
    await assert.rejects(db.query(dashboard), /permission denied/)
    for (const { table, ownerColumn } of surfaces)
      await assert.rejects(
        db.query('select ' + ownerColumn + ' from public.' + table),
        /permission denied/,
        table,
      )
  } finally {
    await db.close()
  }
})
