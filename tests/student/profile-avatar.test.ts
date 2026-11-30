import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import {
  cropSquare,
  validateAvatar,
} from '../../src/widgets/profile/model/avatar-crop.ts'

test('avatar validation checks signatures and size, square crop stays inside the image', async () => {
  await validateAvatar(
    new Blob([Uint8Array.of(255, 216, 255)], { type: 'image/jpeg' }),
  )
  await validateAvatar(
    new Blob([Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10)], {
      type: 'image/png',
    }),
  )
  await validateAvatar(new Blob(['RIFF0000WEBP'], { type: 'image/webp' }))
  await assert.rejects(
    validateAvatar(new Blob(['<svg/>'], { type: 'image/png' })),
    /JPEG/,
  )
  await assert.rejects(
    validateAvatar(new Blob([new Uint8Array(10 * 1024 * 1024 + 1)])),
    /10 МБ/,
  )
  assert.deepEqual(cropSquare(1000, 500, { x: 0.5, y: 0.5, zoom: 1 }), {
    x: 250,
    y: 0,
    size: 500,
  })
  assert.deepEqual(cropSquare(400, 800, { x: 1, y: 0, zoom: 2 }), {
    x: 200,
    y: 0,
    size: 200,
  })
})

test('avatar migration isolates two accounts and protects the active file until replacement', async () => {
  const db = await PGlite.create()
  try {
    await db.exec(`
      create role authenticated; create role anon; create role service_role bypassrls;
      create schema auth; create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      grant usage on schema auth to authenticated, anon;
      create schema storage;
      create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
      create table storage.objects(bucket_id text references storage.buckets(id), name text, owner_id text);
      alter table storage.objects enable row level security;
      grant usage on schema storage to authenticated, anon;
      grant select, insert, delete on storage.objects to authenticated, anon;
    `)
    for (const file of [
      '20261127180000_catalog_and_schedule.sql',
      '20261127180100_student_data.sql',
      '20261201100000_profile_avatars.sql',
    ]) {
      await db.exec(
        await readFile(
          new URL('../../supabase/migrations/' + file, import.meta.url),
          'utf8',
        ),
      )
    }
    const a = '11111111-1111-4111-8111-111111111111'
    const b = '22222222-2222-4222-8222-222222222222'
    const path = a + '/33333333-3333-4333-8333-333333333333.jpg'
    await db.query('insert into auth.users values ($1),($2)', [a, b])
    assert.deepEqual(
      (
        await db.query(
          "select public, file_size_limit::int from storage.buckets where id='profile-avatars'",
        )
      ).rows,
      [{ public: false, file_size_limit: 524288 }],
    )
    const as = async (id: string) => {
      await db.exec('reset role; set role authenticated')
      await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
        id,
      ])
    }
    const insert = (name: string, owner: string) =>
      db.query("insert into storage.objects values ('profile-avatars',$1,$2)", [
        name,
        owner,
      ])
    const remove = (name: string) =>
      db.query('delete from storage.objects where name=$1 returning name', [
        name,
      ])
    const assign = (id: string, name: string | null) =>
      db.query(
        'update public.profiles set avatar_path=$2 where id=$1 returning id',
        [id, name],
      )
    await as(a)
    await insert(path, a)
    await assign(a, path)
    assert.equal((await remove(path)).rows.length, 0)
    await as(b)
    assert.equal(
      (await db.query('select * from storage.objects')).rows.length,
      0,
    )
    assert.equal((await remove(path)).rows.length, 0)
    await assert.rejects(insert(path, b), /row-level security/)
    await assert.rejects(assign(b, path), /profiles_avatar_path_owned/)
    assert.equal((await assign(a, null)).rows.length, 0)
    await db.exec('reset role; set role anon')
    assert.equal(
      (await db.query('select * from storage.objects')).rows.length,
      0,
    )
    await as(a)
    await assign(a, null)
    assert.equal((await remove(path)).rows.length, 1)
  } finally {
    await db.close()
  }
})
