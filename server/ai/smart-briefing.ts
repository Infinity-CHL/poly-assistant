import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../src/shared/api/database.types.ts'
import type { AssistantBlock, AssistantMetadata } from '../../src/shared/lib/assistant-response.ts'
import { campusCodeForRoom } from '../../src/entities/campus/model/campus.ts'
import { createScheduleReader } from '../../src/entities/schedule/api/reader.ts'
import { addCalendarDays, isoWeekday } from '../../src/shared/lib/moscow-date.ts'
import { scheduleHref } from '../../src/shared/lib/schedule-link.ts'
import { semesterEvents, semesterHorizon, smartDay } from '../../src/shared/lib/smart-day.ts'
import { calendarDateLabel, moscowClock, moscowDay } from '../../src/shared/lib/student-date.ts'
import { universityLinks } from '../../src/shared/lib/university-links.ts'
import { smartDayUi } from '../../src/shared/i18n/smart-day.ts'
import { normalize } from './knowledge/retrieval.ts'
import { studentSchedule } from './schedule/intelligence.ts'
import type { ScheduleAnswer } from './schedule/tools.ts'
import { readTasks, taskAnswer } from './student/tasks.ts'

export const briefingTool = 'get_smart_day_briefing'

export function briefingPlan(query: string, now: Date, previous?: AssistantMetadata['context']) {
  const text = normalize(query).trim().replace(/[?!.]+$/u, '').trim().replace(/^(?:а|and)\s+/u, '')
  const today = moscowDay(now)
  let mode: 'agenda' | 'tasks' | 'windows' | 'next_exam' | 'preparation'
  if (/^(?:когда (?:у меня )?(?:ближайший|следующий) экзамен|when is (?:my|the) (?:next|nearest) exam)$/u.test(text)) {
    mode = 'next_exam'
  } else if (/^(?:что (?:мне )?подготовить к (?:первой )?сессии|как подготовиться к (?:первой )?сессии|what (?:should|do) i (?:prepare|need to prepare) for (?:my |the )?(?:first )?(?:exam session|exams)|how (?:can|should) i prepare for (?:my |the )?(?:first )?(?:exam session|exams))$/u.test(text)) {
    mode = 'preparation'
  } else if (/^(?:когда (?:у меня )?(?:будет )?свободное время|when (?:do i have|is my) free time)(?: (?:сегодня|завтра|today|tomorrow))?$/u.test(text)) {
    mode = 'windows'
  } else if (/^(?:что (?:мне )?нужно сделать (?:сегодня|завтра)|какие (?:у меня )?дедлайны на этой неделе|what (?:do i need to|should i) do (?:today|tomorrow)|(?:what are my|what|which) deadlines (?:do i have )?(?:for )?this week)$/u.test(text)) {
    mode = 'tasks'
  } else if (/^(?:что у меня (?:сегодня|завтра|послезавтра)|какие (?:у меня )?планы на (?:сегодня|завтра)|what(?:'s| is) (?:on (?:my|the) (?:agenda|schedule)|planned) (?:today|tomorrow)|what do i have (?:today|tomorrow)|what are my plans for (?:today|tomorrow))$/u.test(text) ||
    (previous?.tool === briefingTool && /^(?:what about )?(?:сегодня|завтра|послезавтра|today|tomorrow|the day after tomorrow)$/u.test(text))) {
    mode = 'agenda'
  } else return undefined
  const week = /этой неделе|this week/u.test(text)
  const offset = /послезавтра|day after tomorrow/u.test(text) ? 2 : /завтра|tomorrow/u.test(text) ? 1 : 0
  const previousDay = mode === 'windows' && previous?.tool === briefingTool && !/сегодня|завтра|today|tomorrow/u.test(text) ? previous.date : undefined
  const start = previousDay ?? addCalendarDays(today, week ? 1 - isoWeekday(today) : offset)
  return { mode, start, end: addCalendarDays(start, week ? 7 : 1), today }
}

async function available<T>(value: Promise<T>, signal: AbortSignal) {
  const result = await value.catch(() => undefined)
  signal.throwIfAborted()
  return result
}

export async function smartBriefing(
  client: SupabaseClient<Database>, owner: string, plan: NonNullable<ReturnType<typeof briefingPlan>>,
  now: Date, signal: AbortSignal, language: 'ru' | 'en',
): Promise<ScheduleAnswer> {
  const en = language === 'en'
  const words = smartDayUi[language]
  const { mode, start, end, today } = plan
  const full = mode === 'agenda'
  const exams = full || mode === 'next_exam' || mode === 'preparation'
  const useSchedule = mode !== 'tasks'
  const daySpan = full || mode === 'windows'
  const reader = createScheduleReader(client, signal)
  const student = useSchedule ? await available(studentSchedule(client, owner, signal), signal) : undefined
  const tasksIntent = { name: 'get_tasks', filter: 'incomplete' } as const
  const [rows, scopes, session, sessionSync, tasks] = await Promise.all([
    student && daySpan ? available(reader.day(student, start), signal) : undefined,
    student && daySpan ? available(reader.coverageRange(student.groupId, start, end, 'regular'), signal) : undefined,
    student && exams ? available(reader.session(student, today, addCalendarDays(today, semesterHorizon)), signal) : undefined,
    student && exams ? available(reader.lastSync(student.groupId, 'session'), signal) : undefined,
    mode === 'windows' || mode === 'next_exam' ? undefined : available(readTasks(client, owner, tasksIntent, now, signal, undefined, true), signal),
  ])
  const data = smartDay({
    day: start, now: now.getTime(), owner, rows, scopes, tasks,
    subgroup: student?.subgroupId, campus: campusCodeForRoom,
  })
  const notes: string[] = []
  const blocks: AssistantBlock[] = []
  const time = (at: number) => moscowClock(new Date(at).toISOString())
  const count = (text: string, value: number) => text.replace('{{count}}', String(value))
  const range = (from: number, to: number) => time(from) + '–' + time(to)
  const first = data.lessons[0]
  const timeline = data.agenda.map((item) => item.kind === 'lesson'
    ? { title: time(item.at) + ' · ' + (item.lesson.row.subject_name ?? (en ? 'Class' : 'Занятие')) }
    : { title: time(item.at) + ' · ' + item.task.title, detail: words.due })
  if (daySpan) {
    if (student && (!rows || !scopes)) notes.push(en ? 'The schedule is temporarily unavailable.' : 'Расписание временно недоступно.')
    if (data.state !== 'confirmed' && (mode === 'windows' || !first) && rows && scopes)
      notes.push(en ? 'I can’t verify the schedule for this period. Check the official timetable.' : 'Не могу подтвердить расписание на этот период. Проверь официальный источник.')
    if (data.uncertain) notes.push(words.uncertain)
    if (full && first && data.latestEnd !== undefined) {
      const countLabel = data.state === 'confirmed' ? words.classes
        : en ? 'Classes in the saved schedule: {{count}}' : 'Занятий в сохранённом расписании: {{count}}'
      notes.push(count(countLabel, data.lessons.length) + '. ' + words.firstLast
        .replace('{{first}}', time(first.start)).replace('{{last}}', time(data.latestEnd) + '.'))
    } else if (full && data.state === 'confirmed' && !data.uncertain) notes.push(words.noClasses)
    if (full && timeline.length) blocks.push({ type: 'schedule', title: words.timeline + ' · ' + calendarDateLabel(start, language), items: timeline.slice(0, 16), href: scheduleHref(start) })
    if (data.windows.length) blocks.push({
      type: 'free_time', title: words.windows, href: scheduleHref(start),
      items: data.windows.slice(0, 16).map((gap) => ({
        title: range(gap.start, gap.end), detail: count(words.minutes, gap.minutes) + (gap.travel ? ' · ' + words.travel : ''),
      })),
    })
    if (mode === 'windows' && data.windows.length) notes.push(en ? 'Here are the confirmed gaps of 30 minutes or more.' : 'В карточке — подтверждённые окна от 30 минут.')
    if (data.state === 'confirmed' && !data.uncertain && !data.windows.length) notes.push(words.noWindows)
    if (mode === 'windows' && (data.state !== 'confirmed' || data.uncertain)) notes.push(words.unknownWindows)
  }
  const upcoming = session && semesterEvents(session, student?.subgroupId, now.getTime())
    .filter(({ row }) => mode !== 'next_exam' || /экзамен|\bexam\b/iu.test(row.lesson_type ?? ''))
  if (exams) {
    const found = upcoming?.slice(0, full || mode === 'next_exam' ? 1 : 4)
    if (found?.length) {
      const exam = found[0]
      if (mode === 'next_exam' && exam) {
        notes.push((en ? 'Next listed exam: ' : 'Ближайший экзамен в расписании: ') +
          calendarDateLabel(moscowDay(new Date(exam.start)), language) + ' · ' + time(exam.start) + '.')
      }
      if (!sessionSync) notes.push(words.unconfirmed)
      else if (now.getTime() - Date.parse(sessionSync.last_synced_at) > 7 * 86_400_000) notes.push(words.stale)
      blocks.push({
      type: 'schedule', title: words.session, href: '/schedule/semester',
      summary: en ? 'Check details with the official timetable.' : 'Сверь детали с официальным расписанием.',
      items: found.map(({ row, start: at, uncertain }) => ({
        title: calendarDateLabel(moscowDay(new Date(at)), language) + ' ' + time(at) + ' · ' + (row.subject_name ?? row.lesson_type ?? ''),
        detail: uncertain ? words.uncertain : undefined,
      })),
      })
    }
    else notes.push(words.sessionUnknown)
    if (mode === 'preparation') notes.push(en
      ? 'Confirm the format and topics with the teacher, then break your preparation into tasks.'
      : 'Уточни у преподавателя формат и темы аттестации, затем раздели подготовку на задачи.')
  }
  const incomplete = tasks?.filter((task) => task.owner_id === owner && task.status === 'pending')
  const deadlineRows = incomplete?.filter((task) => {
    if (!task.due_at || !Number.isFinite(Date.parse(task.due_at)) || Date.parse(task.due_at) <= now.getTime()) return false
    const date = moscowDay(new Date(task.due_at))
    return mode === 'preparation' ? Date.parse(task.due_at) > now.getTime() : date >= start && date < end
  })
  if (deadlineRows) {
    const isWeek = end !== addCalendarDays(start, 1)
    const intent = { name: 'get_upcoming_deadlines', range: mode === 'preparation' ? 'upcoming' : isWeek ? 'week' : start === today ? 'today' : 'tomorrow' } as const
    if (deadlineRows.length) blocks.push(...taskAnswer(deadlineRows, intent, now, { start, end }, language).metadata.blocks)
    notes.push(mode === 'preparation' || isWeek
      ? (en ? 'Listed deadlines: ' : 'Дедлайнов в списке: ') + deadlineRows.length + '.'
      : count(words.deadlines, deadlineRows.length) + '.')
    if (full || (mode === 'tasks' && start === today && !isWeek)) {
      if (data.overdue.length) {
        notes.push(count(words.overdue, data.overdue.length) + '.')
        blocks.push(...taskAnswer(data.overdue, { name: 'get_overdue_tasks' }, now, undefined, language).metadata.blocks)
      }
      const undated = incomplete?.filter((task) => task.due_at === null) ?? []
      if (undated.length)
        blocks.push(...taskAnswer(undated, { name: 'get_tasks', filter: 'undated' }, now, undefined, language).metadata.blocks)
    }
    if (full && !deadlineRows.length && data.upcomingDeadlines.length) {
      const nearest = taskAnswer(data.upcomingDeadlines.slice(0, 3),
        { name: 'get_upcoming_deadlines', range: 'upcoming' }, now, undefined, language)
      blocks.push(...nearest.metadata.blocks.map((block) => ({ ...block, title: words.upcoming })))
    }
  } else if (full || mode === 'tasks' || mode === 'preparation') {
    notes.push(en ? 'Your tasks are temporarily unavailable.' : 'Личные задачи временно недоступны.')
  }
  return {
    text: notes.join(' ') || (en ? 'See your study plan below.' : 'Учебный план — в карточке.'),
    metadata: {
      blocks,
      sources: useSchedule ? [{
        title: en ? 'Moscow Polytech timetable' : 'Расписание Московского Политеха',
        url: universityLinks.schedule,
      }] : [],
      context: {
        date: start, periodEnd: end, tool: briefingTool, topic: mode === 'tasks' ? 'tasks' : 'schedule',
        ...(full && { compound: 'agenda' as const }),
        ...(tasks && { taskIds: [...new Set([...(deadlineRows ?? []), ...data.overdue].map((row) => row.id))].slice(0, 16) }),
      },
    },
  }
}
