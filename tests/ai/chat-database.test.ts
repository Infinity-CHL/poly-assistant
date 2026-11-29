import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'

const owner = '10000000-0000-4000-8000-000000000001'
const other = '10000000-0000-4000-8000-000000000002'
const chat = '20000000-0000-4000-8000-000000000001'
const nextChat = '20000000-0000-4000-8000-000000000002'
const userMessage = '30000000-0000-4000-8000-000000000001'
const nextMessage = '30000000-0000-4000-8000-000000000002'
const attempt = '40000000-0000-4000-8000-000000000001'
const retryAttempt = '40000000-0000-4000-8000-000000000002'

test('миграция сохраняет завершённый и прерванный ответ, выдерживает повторы и изолирует владельцев', async () => {
  const db = await PGlite.create()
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
    for (const migration of [
      '20261127180000_catalog_and_schedule.sql',
      '20261127180100_student_data.sql',
      '20261128110000_chat_history.sql',
      '20261128120000_assistant_metadata.sql',
    ]) {
      await db.exec(
        await readFile(
          new URL('../../supabase/migrations/' + migration, import.meta.url),
          'utf8',
        ),
      )
    }

    await db.query('insert into auth.users values ($1), ($2)', [owner, other])
    const begin = async (
      params: [
        string,
        string,
        boolean,
        string,
        string,
        string | null,
        number,
        number,
        number,
        number,
      ],
    ) => {
      const result = await db.query<{
        turn: {
          run: boolean
          status: string
          answerId: string
          history: unknown[]
        }
      }>(
        'select public.begin_chat_turn($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) as turn',
        params,
      )
      const turn = result.rows[0]?.turn
      assert(turn)
      return turn
    }
    const finish = async (
      by: string,
      answer: string,
      id: string,
      status: string,
      text: string,
    ) => {
      const result = await db.query<{ saved: boolean }>(
        'select public.finish_chat_turn($1,$2,$3,$4,$5,$6) as saved',
        [by, chat, answer, id, status, text],
      )
      return result.rows[0]?.saved
    }
    const first = [
      owner,
      chat,
      true,
      userMessage,
      attempt,
      'Первый вопрос',
      1,
      2,
      2,
      20,
    ] as const
    await db.exec('set role service_role')
    const created = await begin([...first])
    assert.equal(created.run, true)
    assert.deepEqual(created.history, [
      { role: 'user', content: 'Первый вопрос' },
    ])
    await assert.rejects(begin([...first]), /rate_limited/)
    assert.equal(
      await finish(other, created.answerId, attempt, 'completed', 'чужой'),
      false,
    )
    assert.equal(
      await finish(owner, created.answerId, attempt, 'interrupted', 'Начало'),
      true,
    )

    const replay = await begin([...first])
    assert.equal(replay.run, false)
    assert.equal(replay.status, 'interrupted')
    const regenerated = await begin([
      owner,
      chat,
      false,
      userMessage,
      retryAttempt,
      null,
      1,
      2,
      2,
      20,
    ])
    assert.equal(regenerated.answerId, created.answerId)
    assert.equal(
      await finish(owner, created.answerId, attempt, 'completed', 'устаревший'),
      false,
    )
    const savedCard = await db.query<{ saved: boolean }>(
      "select public.finish_chat_turn_with_metadata($1,$2,$3,$4,'completed','Готово',$5::jsonb) as saved",
      [
        owner,
        chat,
        created.answerId,
        retryAttempt,
        JSON.stringify({
          blocks: [
            { type: 'document', title: 'Справка' },
            { type: 'tasks', title: 'Мои задачи', href: '/tasks' },
            {
              type: 'campus',
              title: 'Павла Корчагина',
              href: '/navigation',
              mapHref:
                'https://www.google.com/maps/search/?api=1&query=Павла+Корчагина',
            },
            {
              type: 'schedule',
              title: 'Расписание · 261-322',
              href: '/schedule',
            },
          ],
          sources: [],
          context: {
            compound: 'agenda',
            topic: 'schedule',
            date: '2026-11-29',
            periodEnd: '2026-11-30',
          },
        }),
      ],
    )
    assert.equal(savedCard.rows[0]?.saved, true)
    await assert.rejects(
      begin([
        owner,
        nextChat,
        true,
        nextMessage,
        attempt,
        'Новый',
        1,
        10,
        100,
        20,
      ]),
      /chat_limit/,
    )
    await assert.rejects(
      begin([
        owner,
        chat,
        false,
        nextMessage,
        attempt,
        'Продолжение',
        1,
        2,
        100,
        20,
      ]),
      /message_limit/,
    )
    await assert.rejects(
      begin([
        owner,
        chat,
        false,
        nextMessage,
        attempt,
        'Продолжение',
        1,
        10,
        2,
        20,
      ]),
      /quota_exceeded/,
    )
    await assert.rejects(
      begin([
        other,
        chat,
        true,
        nextMessage,
        attempt,
        'Попытка',
        1,
        10,
        100,
        20,
      ]),
      /chat_not_found/,
    )

    await db.exec(
      "reset role; set request.jwt.claim.sub = '" +
        other +
        "'; set role authenticated",
    )
    assert.deepEqual(
      (await db.query('select id, status from public.chat_messages')).rows,
      [],
    )
    assert.deepEqual(
      (await db.query("update public.chats set title = 'Чужой' returning id"))
        .rows,
      [],
    )
    assert.deepEqual(
      (await db.query('delete from public.chats returning id')).rows,
      [],
    )
    await assert.rejects(begin([...first]), { code: '42501' })

    await db.exec(
      "reset role; set request.jwt.claim.sub = '" +
        owner +
        "'; set role authenticated",
    )
    const metadata = await db.query(
      'select assistant_metadata from public.chat_messages where id = $1',
      [created.answerId],
    )
    assert.deepEqual(metadata.rows, [
      {
        assistant_metadata: {
          blocks: [
            { type: 'document', title: 'Справка' },
            { type: 'tasks', title: 'Мои задачи', href: '/tasks' },
            {
              type: 'campus',
              title: 'Павла Корчагина',
              href: '/navigation',
              mapHref:
                'https://www.google.com/maps/search/?api=1&query=Павла+Корчагина',
            },
            {
              type: 'schedule',
              title: 'Расписание · 261-322',
              href: '/schedule',
            },
          ],
          sources: [],
          context: {
            compound: 'agenda',
            topic: 'schedule',
            date: '2026-11-29',
            periodEnd: '2026-11-30',
          },
        },
      },
    ])
    const rows = await db.query(
      'select role, content, status from public.chat_messages order by created_at',
    )
    assert.deepEqual(rows.rows, [
      { role: 'user', content: 'Первый вопрос', status: 'completed' },
      { role: 'assistant', content: 'Готово', status: 'completed' },
    ])
    await assert.rejects(
      db.query(
        "insert into public.chat_messages (chat_id, role, content) values ($1, 'assistant', 'подделка')",
        [chat],
      ),
      { code: '42501' },
    )
    assert.equal(
      (
        await db.query(
          "update public.chats set title = 'Новое название' returning title",
        )
      ).rows.length,
      1,
    )
    assert.equal(
      (await db.query('delete from public.chats returning id')).rows.length,
      1,
    )
    assert.deepEqual(
      (await db.query('select id from public.chat_messages')).rows,
      [],
    )
  } finally {
    await db.close()
  }
})
