import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'

test('Pioneer assigns the first 100 eligible accounts once and preserves private ownership', async () => {
  const db = await PGlite.create()
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create role supabase_auth_admin;
      create schema auth;
      grant usage on schema auth to authenticated;
      create table auth.users(
        id uuid primary key, email text, email_confirmed_at timestamptz,
        created_at timestamptz, is_anonymous boolean, deleted_at timestamptz, banned_until timestamptz
      );
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
    `)
    for (const migration of [
      '20261127180000_catalog_and_schedule.sql',
      '20261127180100_student_data.sql',
      '20261204100000_account_integrity.sql',
      '20261205100000_staff_console.sql',
      '20261205201455_poly_pioneer.sql',
      '20261206145439_pioneer_congratulations.sql',
      '20261206162621_profile_badge_selection.sql',
    ]) {
      await db.exec(
        await readFile(
          new URL('../../supabase/migrations/' + migration, import.meta.url),
          'utf8',
        ),
      )
    }
    const group = '00000000-0000-4000-8000-000000000001'
    const account = (number: number) =>
      '00000000-0000-4000-9000-' + String(number).padStart(12, '0')
    await db.query(
      "insert into public.academic_groups (id, code) values ($1, '261-322')",
      [group],
    )
    await db.exec(`
      insert into auth.users (id, email, email_confirmed_at, created_at, is_anonymous, banned_until)
      select ('00000000-0000-4000-9000-' || lpad(i::text, 12, '0'))::uuid,
        'student' || i || case when i = 3 then '@mailinator.com' else '@example.org' end,
        case when i <> 1 then now() end,
        now() - interval '1 day' + i * interval '1 second',
        i = 5, case when i = 6 then now() + interval '1 hour' end
      from generate_series(1, 108) as users(i);
    `)
    await db.query(
      "update public.profiles set display_name = 'Zhào O’Neill', group_id = $1 where id <> $2",
      [group, account(4)],
    )
    await db.query(
      "insert into app_private.achievement_exclusions values ('poly-pioneer-2026', $1)",
      [account(2)],
    )
    const issue = () =>
      db.query<{ count: number }>(
        'select app_private.issue_poly_pioneer() as count',
      )
    assert.deepEqual((await issue()).rows, [{ count: 0 }])
    await db.exec(
      'update app_private.achievement_editions set enrollment_open = true',
    )
    const attempts = await Promise.all([issue(), issue()])
    assert.deepEqual(
      attempts
        .flatMap(({ rows }) => rows.map(({ count }) => count))
        .sort((a, b) => a - b),
      [0, 100],
    )
    assert.deepEqual(
      (
        await db.query(
          'select serial, owner_id from public.achievement_awards where serial in (1, 100) order by serial',
        )
      ).rows,
      [
        { serial: 1, owner_id: account(7) },
        { serial: 100, owner_id: account(106) },
      ],
    )
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
      account(7),
    ])
    await db.exec('set role authenticated')
    assert.deepEqual(
      (await db.query('select serial from public.achievement_awards')).rows,
      [{ serial: 1 }],
    )
    assert.deepEqual(
      (
        await db.query(
          'select public.acknowledge_poly_pioneer() as acknowledged',
        )
      ).rows,
      [{ acknowledged: true }],
    )
    const first = (
      await db.query<{ celebrated_at: string | null }>(
        'select celebrated_at from public.achievement_awards',
      )
    ).rows
    assert.ok(first[0]?.celebrated_at)
    assert.deepEqual(
      (
        await db.query(
          "select public.select_profile_badge('poly-pioneer-2026') as selected",
        )
      ).rows,
      [{ selected: true }],
    )
    assert.deepEqual(
      (await db.query('select displayed from public.achievement_awards')).rows,
      [{ displayed: true }],
    )
    assert.deepEqual(
      (
        await db.query(
          "select public.select_profile_badge('unowned') as selected",
        )
      ).rows,
      [{ selected: false }],
    )
    assert.deepEqual(
      (await db.query('select displayed from public.achievement_awards')).rows,
      [{ displayed: true }],
    )
    assert.deepEqual(
      (await db.query('select public.select_profile_badge(null) as selected'))
        .rows,
      [{ selected: true }],
    )
    assert.deepEqual(
      (await db.query('select displayed from public.achievement_awards')).rows,
      [{ displayed: false }],
    )
    await assert.rejects(
      db.query('update public.achievement_awards set displayed = true'),
      { code: '42501' },
    )
    await db.query('select public.acknowledge_poly_pioneer()')
    assert.deepEqual(
      (
        await db.query<{ celebrated_at: string | null }>(
          'select celebrated_at from public.achievement_awards',
        )
      ).rows,
      first,
    )
    await assert.rejects(
      db.query('update public.achievement_awards set celebrated_at = null'),
      { code: '42501' },
    )
    await assert.rejects(db.query('delete from public.achievement_awards'), {
      code: '42501',
    })
    await assert.rejects(
      db.query(
        "insert into public.achievement_awards (edition_id,serial) values ('poly-pioneer-2026',101)",
      ),
      { code: '42501' },
    )
    await assert.rejects(issue(), { code: '42501' })
    await assert.rejects(db.query('select public.get_pioneer_stats()'), {
      code: '42501',
    })
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
      account(108),
    ])
    assert.deepEqual(
      (await db.query('select serial from public.achievement_awards')).rows,
      [],
    )
    assert.deepEqual(
      (
        await db.query(
          'select public.acknowledge_poly_pioneer() as acknowledged',
        )
      ).rows,
      [{ acknowledged: false }],
    )
    await db.exec('reset role')
    assert.deepEqual(
      (
        await db.query(
          'select count(*)::int as count from public.achievement_awards where celebrated_at is not null',
        )
      ).rows,
      [{ count: 1 }],
    )
    await db.query('delete from auth.users where id = $1', [account(7)])
    assert.deepEqual((await issue()).rows, [{ count: 0 }])
    await db.query("insert into app_private.staff_roles values ($1, 'admin')", [
      account(108),
    ])
    await db.exec('set role authenticated')
    assert.deepEqual(
      (await db.query('select public.get_pioneer_stats() as stats')).rows,
      [{ stats: { issued: 100, capacity: 100 } }],
    )
    await db.exec('reset role; set role anon')
    await assert.rejects(db.query('select public.select_profile_badge(null)'), {
      code: '42501',
    })
    await assert.rejects(db.query('select public.acknowledge_poly_pioneer()'), {
      code: '42501',
    })
    await assert.rejects(
      db.query('select serial from public.achievement_awards'),
      { code: '42501' },
    )
  } finally {
    await db.close()
  }
})
