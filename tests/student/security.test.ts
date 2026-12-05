import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { initializeStorage } from '../fixtures/supabase-storage.ts'

test('all migrations preserve RLS, RPC privileges and isolation of two students', async () => {
  const db = await PGlite.create()
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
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
      'begin_assistant_turn',
      'finish_assistant_turn',
      'get_assistant_quota',
      'begin_assistant_model',
      'finish_assistant_turn_with_usage',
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
        ['refresh_student_notifications', 'get_admin_dashboard'].includes(name),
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
    await db.exec('reset role; set role anon')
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
