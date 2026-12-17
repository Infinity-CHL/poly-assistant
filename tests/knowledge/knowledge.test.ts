import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { initializeStorage } from '../fixtures/supabase-storage.ts'
import { initializeIdentities } from '../fixtures/supabase-identities.ts'
import { categories } from '../../server/knowledge/contract.ts'
import {
  loadDataset,
  validateDataset,
} from '../../server/knowledge/validate.ts'
import { importKnowledge } from '../../server/knowledge/importer.ts'

test('the editorial dataset covers all categories and rejects invalid, duplicate or unlinked records', async () => {
  const { sources, documents } = await loadDataset()
  assert.equal(documents.length, 35)
  assert.equal(documents.filter((doc) => doc.kind === 'verified').length, 33)
  assert.deepEqual(
    new Set(documents.map((doc) => doc.category)),
    new Set(Object.keys(categories)),
  )
  const first = documents[0]!
  const source = sources[0]!
  assert.throws(
    () => validateDataset(sources, [...documents, first]),
    /documents.id.duplicate/,
  )
  assert.throws(
    () => validateDataset([...sources, source], documents),
    /sources.id.duplicate/,
  )
  assert.throws(
    () => validateDataset(sources, [{ ...first, sourceId: 'missing' }]),
    /sourceId/,
  )
  assert.throws(
    () => validateDataset(sources, [{ ...first, category: 'other' }]),
    /category/,
  )
  assert.throws(
    () => validateDataset(sources, [{ ...first, title: '' }]),
    /title/,
  )
  assert.throws(
    () =>
      validateDataset(
        [{ ...source, url: 'https://mospolytech.ru.evil.test/' }],
        documents,
      ),
    /url/,
  )
  assert.throws(
    () => validateDataset(sources, [{ ...first, checkedOn: '2026-02-30' }]),
    /checkedOn/,
  )
})

test('migration and importer are atomic, repeatable and separate drafts, demo and publications under RLS', async () => {
  const { sources, documents } = await loadDataset()
  const first = documents.find((doc) => doc.id === 'class-schedule')!
  const draft = documents.find((doc) => doc.kind === 'draft')!
  const demo = {
    ...first,
    id: 'demo-test-card',
    title: 'Тестовая карточка',
    question: 'Это пример?',
    kind: 'demo',
    publication: 'withheld',
    reviewNote: 'Синтетический тест',
  }
  const db = await PGlite.create()
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role authenticator;
      create role service_role bypassrls;
      create role supabase_auth_admin;
      create schema auth;
      create table auth.users (id uuid primary key, email text);
      grant usage on schema auth to anon, authenticated, service_role, supabase_auth_admin;
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
    `)
    await initializeStorage(db)
    await initializeIdentities(db)
    const migrations = new URL('../../supabase/migrations/', import.meta.url)
    for (const file of (await readdir(migrations))
      .filter((name) => name.endsWith('.sql'))
      .sort()) {
      await db.exec(await readFile(new URL(file, migrations), 'utf8'))
    }
    await db.exec(`
      insert into public.document_categories (slug,name) values ('old','Existing');
      insert into public.documents (category_id,slug,title,content,published_at)
      select id,'legacy','Legacy','Existing data',now() from public.document_categories where slug='old';
    `)
    const count = async (table: string) =>
      (
        await db.query<{ count: number }>(
          'select count(*)::int as count from public.' + table,
        )
      ).rows[0]?.count

    const dry = await importKnowledge(db, sources, documents, {
      dryRun: true,
      publish: [first.id],
    })
    assert.equal(dry.inserted, 35)
    assert.equal(dry.published, 1)
    assert.equal(await count('documents'), 1)
    assert.equal(await count('knowledge_sources'), 0)

    const initial = await importKnowledge(db, sources, [...documents, demo])
    assert.equal(initial.inserted, 36)
    assert.equal(initial.published, 0)
    assert.equal(await count('knowledge_documents'), 0)
    const repeat = await importKnowledge(db, sources, [...documents, demo])
    assert.equal(repeat.unchanged, 36)
    assert.equal(repeat.sourcesChanged, 0)
    assert.equal(await count('documents'), 37)

    await assert.rejects(
      importKnowledge(db, sources, [...documents, demo], {
        publish: [draft.id],
      }),
      /publish_requires_verified/,
    )
    await assert.rejects(
      importKnowledge(db, sources, [...documents, demo], {
        publish: [demo.id],
      }),
      /publish_requires_verified/,
    )
    await assert.rejects(
      importKnowledge(db, sources, [{ ...first, title: '' }]),
      /title/,
    )

    const newTitle = 'Расписание занятий по группам'
    const changed = { ...first, title: newTitle }
    await assert.rejects(
      importKnowledge(db, sources, [changed, { ...first, id: 'legacy' }]),
      /legacy_document_id_conflict/,
    )
    const lookup = async () =>
      (
        await db.query<{ title: string }>(
          "select title from public.documents where slug='class-schedule'",
        )
      ).rows[0]?.title
    assert.equal(await lookup(), first.title)
    assert.equal((await importKnowledge(db, sources, [changed])).updated, 1)
    assert.equal(await lookup(), newTitle)
    assert.equal(
      (await importKnowledge(db, sources, [changed], { publish: [first.id] }))
        .published,
      1,
    )
    const guarded = await importKnowledge(db, sources, [first])
    assert.equal(guarded.protected, 1)
    assert.equal(await lookup(), newTitle)

    const editor = '11111111-1111-4111-8111-111111111111'
    const student = '22222222-2222-4222-8222-222222222222'
    await db.query('insert into auth.users(id) values ($1), ($2)', [
      editor,
      student,
    ])
    await db.query("insert into app_private.staff_roles values ($1,'admin')", [
      editor,
    ])
    const readDraft = async (slug: string) => {
      const result = await db.query<{
        data: { base: string; revision: number; title: string } | null
      }>('select public.get_admin_knowledge_draft($1) as data', [slug])
      assert.ok(result.rows[0])
      return result.rows[0].data
    }
    const setIdentity = "select set_config('request.jwt.claim.sub',$1,false)"
    await db.exec('set role authenticated')
    await db.query(setIdentity, [student])
    await assert.rejects(readDraft(draft.id), /admin_access_required/)
    await db.query(setIdentity, [editor])
    const details = await readDraft(draft.id)
    assert.ok(details)
    assert.equal(details.revision, 0)
    assert.equal(await readDraft(first.id), null)
    assert.equal(await readDraft(demo.id), null)
    const saveDraft =
      'select public.save_admin_knowledge_draft($1,$2,$3,$4,$5,$6) as revision'
    const edit = [
      draft.id,
      details.base,
      0,
      'Уточнённый заголовок',
      'Сводка редакции',
      'Нужна проверка источника',
    ]
    await db.query(setIdentity, [student])
    await assert.rejects(db.query(saveDraft, edit), /admin_access_required/)
    await db.query(setIdentity, [editor])
    for (let attempt = 0; attempt < 2; attempt++)
      assert.deepEqual((await db.query(saveDraft, edit)).rows, [
        { revision: 1 },
      ])
    await assert.rejects(
      db.query(saveDraft, [
        ...edit.slice(0, 3),
        'Устаревшая редакция',
        ...edit.slice(4),
      ]),
      /stale_knowledge_draft/,
    )
    assert.equal((await readDraft(draft.id))?.title, 'Уточнённый заголовок')
    await assert.rejects(
      db.query('select * from app_private.knowledge_draft_revisions'),
      /permission denied/,
    )
    assert.equal(await count('knowledge_documents'), 1)
    assert.equal(await count('documents'), 2)
    const direct = await db.query(
      "select slug from public.documents where slug in ('demo-test-card','student-id-unified-date')",
    )
    assert.equal(direct.rows.length, 0)
    const hits = await db.query(
      "select id,source_url,verified_on from public.knowledge_documents where search_text ilike '%пары%'",
    )
    assert.equal(hits.rows.length, 1)
    await db.exec('reset role; set role anon')
    assert.equal(await count('knowledge_documents'), 1)
    await assert.rejects(
      db.query('select reuse_policy from public.knowledge_sources'),
      /permission denied/,
    )
    await db.exec('reset role')
  } finally {
    await db.close()
  }
})
