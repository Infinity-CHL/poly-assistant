import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/shared/api/database.types'
import { validCalendarDate, validTimestamp, readUuid } from '../../../shared/lib/data-validation.ts'
import { object } from '../../../shared/lib/assistant-response.ts'

type BilingualTitle = { ru: string; en: string }

export type GuestDemo = {
  guestId: string
  expiresAt: string
  group: string
  date: string
  lessons: (BilingualTitle & { starts: string; ends: string; room: string })[]
  tasks: (BilingualTitle & { dueOn: string })[]
}

export type GuestResult = { status: 'expired' } | { status: 'unavailable' } | { status: 'disabled' } | { status: 'ready'; demo: GuestDemo }

const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/u

function bilingual(row: Record<string, unknown>) {
  return typeof row.ru === 'string' && typeof row.en === 'string'
    ? { ru: row.ru, en: row.en }
    : undefined
}

function readGuestDemo(value: unknown): GuestDemo | undefined {
  const row = object(value)
  const guestId = readUuid(row.guestId)
  if (!guestId || !validTimestamp(row.expiresAt) || !validCalendarDate(row.date) ||
    typeof row.group !== 'string' || !Array.isArray(row.lessons) || !Array.isArray(row.tasks))
    return

  const lessons = row.lessons.flatMap((item) => {
    const lesson = object(item)
    const title = bilingual(lesson)
    return title && typeof lesson.starts === 'string' && clock.test(lesson.starts) &&
      typeof lesson.ends === 'string' && clock.test(lesson.ends) && typeof lesson.room === 'string'
      ? [{ ...title, starts: lesson.starts, ends: lesson.ends, room: lesson.room }]
      : []
  })
  const tasks = row.tasks.flatMap((item) => {
    const task = object(item)
    const title = bilingual(task)
    return title && validCalendarDate(task.dueOn) ? [{ ...title, dueOn: task.dueOn }] : []
  })
  if (lessons.length !== row.lessons.length || tasks.length !== row.tasks.length) return
  return { guestId, expiresAt: row.expiresAt, group: row.group, date: row.date, lessons, tasks }
}

export function createGuestSession(client: Pick<SupabaseClient<Database>, 'auth' | 'rpc'>) {
  let inFlight: Promise<GuestResult> | undefined

  async function load(): Promise<GuestResult> {
    try {
      const current = await client.auth.getSession()
      if (current.error) return { status: 'unavailable' }
      const session = current.data.session ?? (await client.auth.signInAnonymously()).data.session
      if (!session?.user.is_anonymous) return { status: 'unavailable' }

      const { data, error } = await client.rpc('initialize_guest_demo')
      if (error?.message === 'guest_expired') return { status: 'expired' }
      if (error?.message === 'guest_disabled') return { status: 'disabled' }
      const demo = !error && readGuestDemo(data)
      return demo && demo.guestId === session.user.id
        ? { status: 'ready', demo }
        : { status: 'unavailable' }
    } catch {
      return { status: 'unavailable' }
    }
  }

  async function loadWithLock(): Promise<GuestResult> {
    try {
      const locks = globalThis.navigator?.locks
      return locks
        ? await locks.request('poly-assistant:guest-initialization', load)
        : await load()
    } catch {
      return { status: 'unavailable' }
    }
  }

  return (): Promise<GuestResult> => {
    inFlight ??= loadWithLock().finally(() => { inFlight = undefined })
    return inFlight
  }
}
