import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isLessonForSubgroup, lessonSubgroupNumbers, normalizeLessonAudience } from '../../src/shared/lib/schedule-subgroups.ts'

const directory = [{ id: 'one', code: 'п/г 1' }, { id: 'two', code: '2' }]
const common = { audience: 'group', subgroup_ids: [], subject_name: 'Физика', location_label: 'А-101' } as const
const tagged = { ...common, audience: 'unknown', subject_name: 'Математика (п / г № ２)' } as const

test('a single label filters the other subgroup and common classes stay available to both', () => {
  const rows = [
    { ...common, subgroup_ids: [] },
    { ...tagged, subgroup_ids: [] },
    { ...common, audience: 'subgroups' as const, subgroup_ids: ['one'] },
  ].map((row) => normalizeLessonAudience(row, directory))
  assert.deepEqual(rows.filter((item) => isLessonForSubgroup(item, 'one')).map(({ subject_name }) => subject_name), ['Физика', 'Физика'])
  assert.equal(rows.filter((item) => isLessonForSubgroup(item, 'two')).length, 2)
  assert.equal(rows.filter((item) => isLessonForSubgroup(item)).length, 3)
})

test('conflicting or non-unique labels stay uncertain and the original source stays intact', () => {
  const conflict = { ...tagged, audience: 'subgroups' as const, subgroup_ids: ['one'] }
  const result = normalizeLessonAudience(conflict, directory)
  assert.equal(result.audience, 'unknown')
  assert.deepEqual(lessonSubgroupNumbers(conflict), ['2'])
  assert.deepEqual(result.subgroup_ids, [])
  assert.equal(result.subject_name, conflict.subject_name)
  assert.equal(normalizeLessonAudience({ ...conflict, location_label: 'А-101 (п/г 1)' }, directory).audience, 'unknown')
  assert.equal(normalizeLessonAudience({ ...common, subgroup_ids: [], subject_name: 'Физика п/г 1' }, directory).audience, 'unknown')
  assert.deepEqual(lessonSubgroupNumbers(common), [])
})
