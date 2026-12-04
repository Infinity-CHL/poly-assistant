import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { isComplete } from '../../src/features/auth/model/auth-rules.ts'
import { normalizeProfileName } from '../../src/shared/lib/profile-name.ts'

const names: [string, string | null][] = [
  ['  Анна\u00a0  Иванова ', 'Анна Иванова'],
  ['Анна‑Мария', 'Анна-Мария'],
  ['Jose\u0301  da Silva', 'José da Silva'],
  ['DʼAngelo', 'D’Angelo'],
  ["O'Connor", "O'Connor"],
  ['李', '李'],
  ['김민준', '김민준'],
  ['محمد علي', 'محمد علي'],
  ['आशा शर्मा', 'आशा शर्मा'],
  ['𐐒𐐲𐑊', '𐐒𐐲𐑊'],
  ['A'.repeat(120), 'A'.repeat(120)],
  ['𐐒'.repeat(120) + ' '.repeat(800), '𐐒'.repeat(120)],
  ...[
    '',
    '   ',
    '*',
    '01234',
    '😺',
    'Аня1',
    'Аня*',
    'Аня\n',
    'Аня\t',
    'Аня\u0001',
    'Им\u200bя',
    'Ан\u202eна',
    'Аня\ufeff',
    'Аня\u200d',
    'Е\u034fлена',
    'Иван\ufe0f',
    '\u05b0Давид',
    'Ан--на',
    'Иван-',
    'Администратор',
    'Админ Иванов',
    'аdmin',
    'A D M I N',
    'ＡＤＭＩＮ',
    'Поли',
    'POLY Assistant',
    'Поли Assistant',
    'Официальный ассистент',
    'А'.repeat(121),
  ].map<[string, null]>((value) => [value, null]),
]

test('normalizes international names and rejects invalid or reserved spellings', () => {
  for (const [input, expected] of names) {
    assert.equal(normalizeProfileName(input), expected, JSON.stringify(input))
  }
})

test('account migration enforces name parity, preserves legacy profiles and isolates writes and the Auth hook', async () => {
  const db = await PGlite.create()
  const first = '11111111-1111-4111-8111-111111111111'
  const second = '22222222-2222-4222-8222-222222222222'
  const group = '33333333-3333-4333-8333-333333333333'
  const anotherGroup = '33333333-3333-4333-8333-333333333334'
  const migration = async (name: string) =>
    db.exec(
      await readFile(
        new URL('../../supabase/migrations/' + name, import.meta.url),
        'utf8',
      ),
    )
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create role supabase_auth_admin;
      create schema auth;
      create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      grant usage on schema auth to anon, authenticated;
    `)
    await migration('20261127180000_catalog_and_schedule.sql')
    await migration('20261127180100_student_data.sql')
    await db.query('insert into auth.users values ($1), ($2)', [first, second])
    await db.query(
      "insert into public.academic_groups (id, code) values ($1, '261-322'), ($2, '243-322')",
      [group, anotherGroup],
    )
    await db.query(
      "update public.profiles set display_name = '123*', group_id = $1 where id = $2",
      [group, first],
    )
    await db.query(
      "update public.profiles set display_name = 'Студент Бета', group_id = $1 where id = $2",
      [group, second],
    )
    await db.query(
      "insert into public.tasks (owner_id, title) values ($1, 'Existing task')",
      [first],
    )
    await db.query(
      "insert into public.chats (owner_id, title) values ($1, 'Existing chat')",
      [first],
    )
    await migration('20261204100000_account_integrity.sql')
    for (const [input, expected] of names) {
      const result = await db.query<{ name: string | null }>(
        'select app_private.normalize_profile_name($1) as name',
        [input],
      )
      assert.equal(result.rows[0]?.name, expected, JSON.stringify(input))
    }

    const hook = async (email: string, name: unknown) =>
      (
        await db.query<{ output: unknown }>(
          'select public.hook_validate_new_account($1::jsonb) as output',
          [
            JSON.stringify({
              user: {
                email,
                user_metadata: { display_name: name, role: 'admin' },
              },
            }),
          ],
        )
      ).rows[0]?.output
    await db.exec('set role supabase_auth_admin')
    for (const email of [
      'name@Gmail.com',
      'name@yandex.ru',
      'name@mail.ru',
      'name@example.test',
      'name@notmailinator.com',
    ]) {
      assert.deepEqual(await hook(email, 'Анна'), {})
    }
    const blocked = {
      error: { message: 'poly_disposable_email', http_code: 400 },
    }
    for (const email of [
      'name@MAILINATOR.COM',
      'name@alias.mailinator.com',
      'name@Mailinator.Com.',
    ]) {
      assert.deepEqual(await hook(email, 'Анна'), blocked)
    }
    // A signup draft provides no authority over the stored name or role.
    assert.deepEqual(
      await hook('name@GMAIL.COM', { display_name: 'Администратор' }),
      {},
    )
    await assert.rejects(
      db.query('select * from app_private.signup_domain_rules'),
      { code: '42501' },
    )
    await db.exec(
      "reset role; insert into app_private.signup_domain_rules values ('allow.mailinator.com', false); set role supabase_auth_admin",
    )
    assert.deepEqual(await hook('name@Allow.MAILINATOR.COM', 'Анна'), {})
    assert.deepEqual(await hook('name@other.mailinator.com', 'Анна'), blocked)

    await db.exec('reset role; set role anon')
    await assert.rejects(hook('name@gmail.com', 'Анна'), { code: '42501' })
    await db.exec('reset role; set role authenticated')
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [
      first,
    ])
    await assert.rejects(hook('name@gmail.com', 'Анна'), { code: '42501' })
    await assert.rejects(
      db.query(
        "insert into app_private.signup_domain_rules values ('gmail.com', true)",
      ),
      { code: '42501' },
    )
    const profile = () =>
      db.query<{ display_name: string; group_id: string }>(
        'select display_name, group_id from public.profiles',
      )
    assert.deepEqual((await profile()).rows, [
      { display_name: '123*', group_id: group },
    ])
    assert.equal(isComplete((await profile()).rows[0]), true)
    await db.query('update public.profiles set group_id = $1', [anotherGroup])
    await assert.rejects(
      db.query("update public.profiles set display_name = 'Admin'"),
      { code: '23514' },
    )
    await assert.rejects(
      db.query('update public.profiles set display_name = null'),
      { code: '23514' },
    )
    assert.deepEqual(
      (
        await db.query(
          "update public.profiles set display_name = 'Чужое имя' where id = $1 returning id",
          [second],
        )
      ).rows,
      [],
    )
    await db.query('update public.profiles set display_name = $1', [
      '  Jose\u0301  da Silva ',
    ])
    assert.deepEqual((await profile()).rows, [
      { display_name: 'José da Silva', group_id: anotherGroup },
    ])
    assert.equal((await db.query('select * from public.tasks')).rows.length, 1)
    assert.equal((await db.query('select * from public.chats')).rows.length, 1)
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [
      second,
    ])
    assert.deepEqual((await profile()).rows, [
      { display_name: 'Студент Бета', group_id: group },
    ])
    assert.equal((await db.query('select * from public.tasks')).rows.length, 0)
    assert.equal((await db.query('select * from public.chats')).rows.length, 0)
    assert.equal(
      (await db.query('select * from public.profiles')).fields.some(
        ({ name }) => name === 'role',
      ),
      false,
    )
  } finally {
    await db.close()
  }
})
