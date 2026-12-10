import { createClient } from '@supabase/supabase-js'
import { createScheduleReader } from '../../../src/entities/schedule/api/reader.ts'
import type { Database } from '../../../src/shared/api/database.types.ts'
import { addCalendarDays } from '../../../src/shared/lib/moscow-date.ts'
import { studentSchedule } from '../schedule/intelligence.ts'
import { moscowDate } from '../schedule/intent.ts'

export interface StudentSubjectRequest {
  readonly ownerId: string
  readonly accessToken: string
  readonly signal: AbortSignal
}

export interface StudentSubjectContext {
  load(): Promise<readonly string[]>
}

// Create one context per authenticated request. Cache the in-flight read so
// concurrent consumers share the same result and deadline.
export function createStudentSubjectContext(
  url: URL,
  publishableKey: string,
  request: StudentSubjectRequest,
): StudentSubjectContext {
  const { ownerId, accessToken, signal } = request
  let pending: Promise<readonly string[]> | undefined

  return {
    async load() {
      signal.throwIfAborted()
      pending ??= taskSubjects(
        url,
        publishableKey,
        ownerId,
        accessToken,
        AbortSignal.any([signal, AbortSignal.timeout(6_000)]),
      )
      const subjects = await pending
      signal.throwIfAborted()
      return subjects
    },
  }
}

async function taskSubjects(
  url: URL,
  publishableKey: string,
  ownerId: string,
  accessToken: string,
  signal: AbortSignal,
): Promise<readonly string[]> {
  const client = createClient<Database>(url.href, publishableKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    accessToken: async () => accessToken,
    db: { retry: false },
  })
  const student = await studentSchedule(client, ownerId, signal)
  signal.throwIfAborted()
  if (!student) return []

  const today = moscowDate(new Date())
  const rows = await createScheduleReader(client, signal).between(
    student,
    addCalendarDays(today, -120),
    addCalendarDays(today, 120),
  )
  signal.throwIfAborted()
  return [
    ...new Set(
      rows.flatMap(({ subject_name }) => (subject_name ? [subject_name] : [])),
    ),
  ]
}

const latinInitials: Readonly<Record<string, string>> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'kh',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'shch',
  э: 'e',
  ю: 'yu',
  я: 'ya',
}

export function matchTaskSubjects(
  reference: string,
  subjects: readonly string[],
) {
  const normalize = (text: string) =>
    text.normalize('NFKC').toLocaleLowerCase('ru').replaceAll('ё', 'е').trim()

  const ref = normalize(reference).replace(/[^\p{L}\d]/gu, '')
  if (ref.length < 2) return []
  return [...new Set(subjects)].filter((name) => {
    const words = normalize(name).match(/[\p{L}\d]+/gu) ?? []
    const initials = words.map((word) => word[0]).join('')
    const latin = [...initials]
      .map((letter) => latinInitials[letter] ?? letter)
      .join('')
    return ref === words.join('') || ref === initials || ref === latin
  })
}
