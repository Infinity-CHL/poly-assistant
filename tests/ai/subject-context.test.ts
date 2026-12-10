import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  createStudentSubjectContext,
  matchTaskSubjects,
} from '../../server/ai/student/subject-context.ts'

test('matches full names and initials without resolving ambiguous subjects', () => {
  const history = 'Основы российской государственности'
  const geometry = 'Основы рациональной геометрии'
  const subjects = [history, geometry, history, 'Теория вероятностей']

  assert.deepEqual(matchTaskSubjects(' О.Р.Г. ', subjects), [history, geometry])
  assert.deepEqual(matchTaskSubjects('ＯＲＧ', subjects), [history, geometry])
  assert.deepEqual(matchTaskSubjects('теория-вероятностей', subjects), [
    subjects[3],
  ])
  assert.deepEqual(matchTaskSubjects('Т', subjects), [])
  assert.deepEqual(matchTaskSubjects('unknown', subjects), [])
})

test('coalesces reads within a request and isolates authentication across requests', async (t) => {
  const url = new URL('https://supabase.example')
  const alpha = {
    ownerId: 'owner-a',
    accessToken: 'token-a',
    group: 'group-a',
    subject: 'Алгебра',
  }
  const beta = {
    ownerId: 'owner-b',
    accessToken: 'token-b',
    group: 'group-b',
    subject: 'Геометрия',
  }
  const counts = new Map<string, number>()

  t.mock.method(
    globalThis,
    'fetch',
    async (resource: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(resource, init)
      const endpoint = new URL(request.url)
      const verified =
        request.headers.get('authorization') === 'Bearer token-a' ? alpha : beta
      assert.equal(
        request.headers.get('authorization'),
        'Bearer ' + verified.accessToken,
      )

      switch (endpoint.pathname) {
        case '/rest/v1/profiles':
          assert.equal(
            endpoint.searchParams.get('id'),
            'eq.' + verified.ownerId,
          )
          return Response.json([
            { group_id: verified.group, subgroup_id: null },
          ])
        case '/rest/v1/academic_groups':
          assert.equal(endpoint.searchParams.get('id'), 'eq.' + verified.group)
          return Response.json([{ code: '261-322' }])
        case '/rest/v1/schedule_calendar':
          assert.equal(
            endpoint.searchParams.get('group_id'),
            'eq.' + verified.group,
          )
          counts.set(verified.ownerId, (counts.get(verified.ownerId) ?? 0) + 1)
          return Response.json([
            { subject_name: verified.subject },
            { subject_name: null },
            { subject_name: verified.subject },
          ])
        default:
          assert.fail('Unexpected path: ' + endpoint.pathname)
      }
    },
  )

  const first = createStudentSubjectContext(url, 'public-key', {
    ...alpha,
    signal: new AbortController().signal,
  })
  const second = createStudentSubjectContext(url, 'public-key', {
    ...beta,
    signal: new AbortController().signal,
  })
  assert.deepEqual(
    await Promise.all([first.load(), first.load(), second.load()]),
    [['Алгебра'], ['Алгебра'], ['Геометрия']],
  )
  assert.deepEqual(await first.load(), ['Алгебра'])
  assert.deepEqual(
    counts,
    new Map([
      ['owner-a', 1],
      ['owner-b', 1],
    ]),
  )

  const nextRequest = createStudentSubjectContext(url, 'public-key', {
    ...alpha,
    signal: new AbortController().signal,
  })
  assert.deepEqual(await nextRequest.load(), ['Алгебра'])
  assert.equal(counts.get(alpha.ownerId), 2)
})

test('an aborted request never starts reading the profile', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    assert.fail('The aborted request must not read student data')
  })
  const controller = new AbortController()
  const context = createStudentSubjectContext(
    new URL('https://supabase.example'),
    'public-key',
    {
      ownerId: 'student',
      accessToken: 'token',
      signal: controller.signal,
    },
  )
  controller.abort()

  await assert.rejects(() => context.load(), { name: 'AbortError' })
  assert.equal(fetch.mock.callCount(), 0)
})
