import { createClient } from '@supabase/supabase-js'
import type { Database } from '../../src/shared/api/database.types.ts'
import { addCalendarDays } from '../../src/shared/lib/moscow-date.ts'
import { scheduleHref } from '../../src/shared/lib/schedule-link.ts'
import {
  object,
  type AssistantBlock,
  type AssistantMetadata,
} from '../../src/shared/lib/assistant-response.ts'
import {
  campusCodeForRoom,
  verifiedCampuses,
} from '../../src/entities/campus/model/campus.ts'
import {
  createScheduleReader,
  type ScheduleEntry,
} from '../../src/entities/schedule/api/reader.ts'
import { type createKnowledgeRetrieval } from './knowledge/rag.ts'
import { unsupportedAction } from './context.ts'
import { normalize } from './knowledge/retrieval.ts'
import { studentSchedule } from './schedule/intelligence.ts'
import {
  moscowDate,
  scheduleIntent,
  validateScheduleArgs,
  type ScheduleArgs,
  type ScheduleTool,
} from './schedule/intent.ts'
import {
  runScheduleTool,
  type ScheduleAnswer,
  type ScheduleFacts,
} from './schedule/tools.ts'
import { campusAnswer, findCampuses } from './student/campuses.ts'
import { readTasks, taskAnswer, type TaskIntent } from './student/tasks.ts'
import { briefingPlan, smartBriefing } from './smart-briefing.ts'
import { studyTravelPlan } from './follow-up.ts'

type Mode =
  'agenda' | 'task_window' | 'next_campus' | 'campus_day' | 'document_window'
const toolNames: Record<Mode, string> = {
  agenda: 'get_study_agenda',
  task_window: 'find_task_window',
  next_campus: 'get_next_lesson_campus',
  campus_day: 'get_lesson_campuses',
  document_window: 'get_document_visit_windows',
}
const purpose: Record<Mode, string> = {
  agenda: 'Показать пары и дедлайны за период',
  task_window: 'Найти промежутки между занятиями для учебной задачи',
  next_campus: 'Показать место ближайшего занятия',
  campus_day: 'Показать площадки занятий за период',
  document_window: 'Показать подтверждённую инструкцию и окна по расписанию',
}

export function crossDomainPlan(query: string, now: Date) {
  if (unsupportedAction(query) || /^(?:(?:please|(?:can|could) you)\s+)*(?:add|create|update|delete|complete|move|mark)\b/u.test(normalize(query))) return undefined
  const text = normalize(query)
  if (
    /(?:добавь|создай|измени|перенеси|удали|отметь).{0,30}(?:задач|дедлайн|пар[уы])/u.test(
      text,
    )
  )
    return undefined
  const classes =
    /(?:^|[^\p{L}])пар(?:а|ы|у|е|ой|ами)?(?=$|[^\p{L}])|заняти|расписани|экзамен|сесси|\b(?:classes|lessons?|schedule|exams?)\b/u.test(
      text,
    )
  const date = /сегодня|завтра|недел|\b(?:today|tomorrow|week)\b|\b\d{4}-\d{2}-\d{2}\b/u.test(text)
  const windows =
    /окн|свободн.{0,15}(?:врем|промежут)|между\s+(?:пар|заняти)|когда.{0,20}(?:найти время|будет время)|\b(?:free time|free slots?|gaps?|between classes)\b/u.test(
      text,
    )
  const campus = /где|аудитори|корпус|кампус|добраться|маршрут|\b(?:where|rooms?|buildings?|campus(?:es)?|directions)\b/u.test(text)
  const next = /(?:следующ|ближайш)\p{L}*\s+(?:(?:моя|мое|мои)\s+)?(?:пар[ауые]|заняти[ея])|\bnext (?:class|lesson)\b/u.test(text)
  const document = /справк|студенческ.{0,10}билет|дубликат.{0,12}диплом|\b(?:certificates?|student id|diploma)\b/u.test(
    text,
  )
  const task = /дедлайн|задач|задани|лабораторн|курсов|\b(?:tasks?|deadlines?|assignments?|coursework)\b/u.test(text)
  let mode: Mode
  if (document && (windows || (classes && /когда|время|\b(?:when|time)\b/u.test(text))))
    mode = 'document_window'
  else if (
    campus &&
    ((classes && (next || /корпус|кампус|\b(?:buildings?|campus(?:es)?)\b/u.test(text))) ||
      (date && /менять\s+(?:корпус|кампус)/u.test(text)))
  )
    mode = next ? 'next_campus' : 'campus_day'
  else if (
    task &&
    (windows || /успею|когда.{0,25}(?:лучше|сделать|выполнить)/u.test(text))
  )
    mode = 'task_window'
  else if (
    (classes && task) ||
    (date &&
      /(?:спланир|распланир|что (?:меня ждет|у меня)|по учебе)|\b(?:plan my (?:day|week|studies))\b/u.test(text))
  )
    mode = 'agenda'
  else if (/^(?:а\s+)?что (?:у меня|меня ждет)\s*[?!.]*$/u.test(text.trim()))
    mode = 'agenda'
  else return undefined

  const parsed = scheduleIntent('Расписание ' + text, now)
  if (parsed === 'clarify') return { mode, text, clarify: true } as const
  const start = parsed?.args.start ?? moscowDate(now)
  let end = parsed?.args.end ?? addCalendarDays(start, 1)
  // Composition is deliberately bounded to one day or one calendar week.
  if (!/недел|\bweek\b/u.test(text)) end = addCalendarDays(start, 1)
  const schedule: ScheduleTool =
    mode === 'next_campus'
      ? 'get_next_lesson'
      : mode === 'agenda' && parsed?.name === 'get_exam_schedule'
        ? 'get_exam_schedule'
        : mode === 'task_window' || mode === 'document_window'
          ? 'get_free_time'
          : 'get_schedule'
  return { mode, schedule, args: { start, end }, text } as const
}

type Provider = {
  selectScheduleFunction(
    model: string,
    definition: { name: string; description: string; parameters: object },
    args: ScheduleArgs,
    signal: AbortSignal,
  ): Promise<{ name: unknown; args: unknown } | undefined>
}
type TaskRows = Awaited<ReturnType<typeof readTasks>>
const deadlineIntent = {
  name: 'get_upcoming_deadlines',
  range: 'today',
} as const satisfies TaskIntent
const activeIntent = {
  name: 'get_tasks',
  filter: 'active',
} as const satisfies TaskIntent

function taskChoice(rows: TaskRows, text: string) {
  const topic = /лабораторн|курсов/u.exec(text)?.[0]
  const named = rows.filter(
    (row) =>
      normalize(row.title).length >= 4 && text.includes(normalize(row.title)),
  )
  const candidates = named.length
    ? named
    : topic
      ? rows.filter((row) => normalize(row.title).includes(topic))
      : rows
  return candidates.length === 1 ? candidates[0] : undefined
}

function taskWindows(
  facts: ScheduleFacts | undefined,
  deadline: string | null,
  duration: number | undefined,
  now: Date,
  date: string,
  language: 'ru' | 'en',
): AssistantBlock | undefined {
  if (!facts) return undefined
  const locale = language === 'en' ? 'en-GB' : 'ru-RU'
  const rangeClock = new Intl.DateTimeFormat(locale, { timeZone: 'Europe/Moscow', hour: '2-digit', minute: '2-digit' })
  const rangeDay = new Intl.DateTimeFormat(locale, { timeZone: 'Europe/Moscow', day: 'numeric', month: 'long' })
  const until = deadline ? Date.parse(deadline) : Infinity
  const items = facts.windows
    .flatMap((window) => {
      const start = new Date(Math.max(window.start.getTime(), now.getTime()))
      const end = new Date(Math.min(window.end.getTime(), until))
      const minutes = Math.floor((end.getTime() - start.getTime()) / 60_000)
      return minutes > 0 && (!duration || minutes >= duration)
        ? [
            {
              title:
                rangeDay.format(start) +
                ', ' +
                rangeClock.format(start) +
                '–' +
                rangeClock.format(end),
              detail:
                minutes +
                (language === 'en' ? " min" : ' мин') +
                (facts.unconfirmed || facts.stale ? (language === 'en' ? " · provisional" : ' · предварительно') : ''),
            },
          ]
        : []
    })
    .slice(0, 12)
  return items.length
    ? {
        type: 'free_time',
        title: (language === 'en' ? "Gaps between classes" : 'Окна между занятиями'),
        items,
        href: scheduleHref(date),
      }
    : undefined
}

function lessonPlaces(row: ScheduleEntry) {
  const places = Array.isArray(row.locations)
    ? row.locations.flatMap((value) => {
        const place = object(value)
        return typeof place.label === 'string' && place.label.trim()
          ? [
              {
                label: place.label,
                roomId: typeof place.roomId === 'string' ? place.roomId : null,
              },
            ]
          : []
      })
    : []
  return places.length
    ? places
    : row.location_label?.trim() || row.room_id
      ? [{ label: row.location_label ?? '', roomId: row.room_id }]
      : []
}

function campusContext(
  facts: ScheduleFacts,
  namedRooms: ReadonlyMap<string, string>,
  next: boolean,
  language: 'ru' | 'en',
  strict = false,
) {
  const campuses = new Set<string>()
  const sequence: string[] = []
  let unclear = false
  let remote = 0
  for (const row of facts.lessons) {
    const places = lessonPlaces(row)
    const distance = places.filter(({ label }) =>
      /(?:^|[^\p{L}])(?:дот|сдо|онлайн|online|дистанц\p{L}*)(?=$|[^\p{L}])/iu.test(
        label,
      ),
    )
    if (distance.length && distance.length === places.length) {
      remote++
      continue
    }
    const codes = places.map(({ label, roomId }) => {
      const directoryCode = roomId ? namedRooms.get(roomId) : undefined
      const prefixCode = campusCodeForRoom(label)
      if (strict && directoryCode && prefixCode && directoryCode !== prefixCode) return undefined
      const direct = directoryCode ?? prefixCode
      if (direct && verifiedCampuses.some((campus) => campus.code === direct))
        return direct
      const matches = strict ? [] : findCampuses(label)
      return matches.length === 1 ? matches[0]?.code : undefined
    })
    const unique = [...new Set(codes)]
    if (!strict) for (const code of codes) if (code) campuses.add(code)
    if (unique.length !== 1 || !unique[0]) unclear = true
    else {
      sequence.push(unique[0])
      campuses.add(unique[0])
    }
  }
  if (
    next &&
    (facts.unconfirmed ||
      facts.lessons.length !== 1 ||
      facts.stale ||
      facts.missingDays.length ||
      unclear ||
      remote)
  )
    campuses.clear()
  const note = [
    remote
      ? next && remote === facts.lessons.length
        ? (language === 'en' ? "This class is online. You don’t need directions to a campus." : 'Занятие дистанционное. Маршрут к корпусу не нужен.')
        : (language === 'en' ? "Some classes are online." : 'Часть занятий проходит дистанционно.')
      : '',
    unclear
      ? (language === 'en' ? "Some classes lack a verified building or room." : 'Корпус или аудитория указаны не для всех занятий либо их нельзя однозначно сопоставить.')
      : '',
    next && !remote && !campuses.size && facts.lessons.length && !unclear
      ? (language === 'en' ? "I can’t verify the building for your next class from these records." : 'Подтвердить корпус ближайшей пары по этим данным нельзя.')
      : '',
    !next && sequence.length > 1 && new Set(sequence).size > 1
      ? unclear || facts.unconfirmed || facts.stale || facts.missingDays.length
        ? (language === 'en' ? "You may need to travel between the listed buildings." : 'По указанным корпусам может потребоваться переход.')
        : (language === 'en' ? "The schedule shows that you’ll need to travel between buildings." : 'По расписанию потребуется переход между корпусами.')
      : '',
    !next &&
    sequence.length > 0 &&
    new Set(sequence).size === 1 &&
    !unclear &&
    !facts.unconfirmed &&
    !facts.stale &&
    !facts.missingDays.length
      ? (language === 'en' ? "All in-person classes in the schedule are in the same building." : 'Все очные занятия в расписании указаны в одном корпусе.')
      : '',
  ]
    .filter(Boolean)
    .join(' ')
  return { campuses, note, unclear, remote }
}

async function settled<T>(promise: Promise<T>, signal: AbortSignal) {
  const result = await promise.then(
    (value) => ({ ok: true as const, value }),
    () => ({ ok: false as const }),
  )
  signal.throwIfAborted()
  return result
}

export function createCrossDomainTools(
  url: URL,
  key: string,
  provider: Provider,
  model: string,
  retrieveKnowledge: ReturnType<typeof createKnowledgeRetrieval>,
) {
  return async function (
    owner: string,
    token: string,
    query: string,
    signal: AbortSignal,
    language: 'ru' | 'en' = 'ru',
    previous?: AssistantMetadata['context'],
  ): Promise<ScheduleAnswer | undefined> {
    const now = new Date()
    const briefing = briefingPlan(query, now, previous)
    const travel = studyTravelPlan(query, previous, now)
    if (travel && 'clarify' in travel)
      return { text: language === 'en' ? 'Which day should I check for your classes?' : 'На какой день посмотреть, куда ехать на пары?' }
    const plan = briefing ? undefined : travel
      ? { mode: 'campus_day' as const, text: query, schedule: 'get_schedule' as const, args: travel.args }
      : crossDomainPlan(query, now)
    if (!briefing && !plan) return undefined
    const client = createClient<Database>(url.href, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      accessToken: async () => token,
      db: { retry: false },
    })
    if (briefing) return smartBriefing(client, owner, briefing, now, signal, language)
    if (!plan) return undefined
    if ('clarify' in plan)
      return {
        text: (language === 'en' ? "Which date or day of the week? I use the academic group in your profile." : 'Уточни дату или день недели. Я использую группу из твоего профиля.'),
      }
    const { mode, text, schedule } = plan
    const expected = plan.args
    // The model receives one safe tool description and dates. Scope and reads are decided on the server.
    const choice = travel ? undefined : await provider
      .selectScheduleFunction(
        model,
        {
          name: toolNames[mode],
          description: purpose[mode],
          parameters: {
            type: 'object',
            properties: {
              start: { type: 'string', description: 'Первый день по Москве' },
              end: {
                type: 'string',
                description: 'Исключающая граница по Москве',
              },
            },
            required: ['start', 'end'],
          },
        },
        expected,
        AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
      )
      .catch(() => undefined)
    signal.throwIfAborted()
    const args =
      (choice?.name === toolNames[mode] &&
        validateScheduleArgs(choice.args, expected)) ||
      expected
    const needsTasks = mode === 'agenda' || mode === 'task_window'
    const taskIntent = mode === 'agenda' ? deadlineIntent : activeIntent
    const taskScope = mode === 'agenda' ? args : undefined
    const [scheduleResult, tasks, document] = await Promise.all([
      settled(
        (async () => {
          const student = await studentSchedule(client, owner, signal)
          return student
            ? runScheduleTool(
                createScheduleReader(client, signal),
                schedule,
                args,
                student,
                now,
                undefined,
                true,
                language,
              )
            : undefined
        })(),
        signal,
      ),
      needsTasks
        ? settled(
            readTasks(client, owner, taskIntent, now, signal, taskScope),
            signal,
          )
        : undefined,
      mode === 'document_window'
        ? settled(retrieveKnowledge(token, query, signal, undefined, language), signal)
        : undefined,
    ])
    const answer = scheduleResult.ok ? scheduleResult.value : undefined
    const readFacts = answer?.facts
    const firstStart = readFacts?.lessons[0]?.starts_at
    const facts = travel && readFacts
      ? { ...readFacts, lessons: readFacts.lessons.filter((row) =>
        travel.lesson ? row.id === travel.lesson : !travel.first || row.starts_at === firstStart) }
      : readFacts
    const blocks: AssistantBlock[] = []
    const sources = [...(answer?.metadata?.sources ?? [])]
    const context: AssistantMetadata['context'] = {
      ...answer?.metadata?.context,
      topic: answer?.metadata?.context.topic ?? 'schedule',
      date: answer?.metadata?.context.date ?? args.start,
      periodEnd: answer?.metadata?.context.periodEnd ?? args.end,
      compound: mode,
    }
    const notes: string[] = []
    if (!scheduleResult.ok) notes.push((language === 'en' ? "The schedule is temporarily unavailable." : 'Расписание временно недоступно.'))
    else if (!answer)
      notes.push((language === 'en' ? "Choose an academic group in your profile to view the schedule." : 'Выбери учебную группу в профиле, чтобы проверить расписание.'))
    else {
      notes.push(answer.text)
      blocks.push(...(answer.metadata?.blocks ?? []))
      if (facts?.unconfirmed && !/подгрупп|subgroup/iu.test(answer.text))
        notes.push((language === 'en' ? "Some class details are unverified." : 'Часть сведений о занятиях не подтверждена.'))
    }
    if (tasks) {
      if (!tasks.ok) notes.push((language === 'en' ? "Your tasks are temporarily unavailable." : 'Личные задачи временно недоступны.'))
      else if (mode === 'agenda') {
        const deadlines = taskAnswer(tasks.value, taskIntent, now, taskScope, language)
        if (tasks.value.length) blocks.push(...deadlines.metadata.blocks)
        notes.push(deadlines.text)
        context.taskIds = deadlines.metadata.context.taskIds
      } else {
        const chosen = taskChoice(tasks.value, text)
        if (chosen) {
          const card = taskAnswer([chosen], activeIntent, now, undefined, language)
          blocks.push(...card.metadata.blocks)
          context.taskIds = card.metadata.context.taskIds
          if (chosen.due_at && Date.parse(chosen.due_at) <= now.getTime())
            notes.push((language === 'en' ? "The selected task is overdue." : 'Срок выбранной задачи уже истёк.'))
          else if (!chosen.due_at)
            notes.push((language === 'en' ? "The selected task has no due date." : 'У выбранной задачи нет установленного срока.'))
        } else {
          notes.push(
            tasks.value.length
              ? (language === 'en' ? "Which task should I find time for? I’ll take its deadline into account." : 'Уточни, для какой задачи подобрать окно, чтобы учесть её дедлайн.')
              : (language === 'en' ? "There are no active tasks in your study plan." : 'В учебном плане нет активных задач.'),
          )
        }
        const known =
          /(?:займет|нужно|есть|понадобится)\s+(\d{1,3})\s*(мин(?:ут)?|час\p{L}*)/u.exec(
            text,
          )
        const duration = known?.[1]
          ? Number(known[1]) * (known[2]?.startsWith('час') ? 60 : 1)
          : undefined
        const window = taskWindows(facts, chosen?.due_at ?? null, duration, now, args.start, language)
        if (facts) {
          const original = blocks.findIndex(
            (block) => block.type === 'free_time',
          )
          if (original >= 0) blocks.splice(original, 1)
          if (window) {
            blocks.unshift(window)
            notes[0] = (language === 'en' ? "See the card for gaps in the saved schedule." : 'Окна по сохранённому расписанию — в карточке.')
          } else if (facts.missingDays.length === 0)
            notes[0] =
              (language === 'en' ? "The saved schedule has no suitable gaps between classes." : 'В сохранённом расписании не найдено подходящих окон между парами.')
          if (facts.missingDays.length && window)
            notes.push((language === 'en' ? "Part of this period is missing from the import." : 'Часть периода не покрыта импортом.'))
          if (!window && facts.stale && !/устарев|out of date/iu.test(notes[0] ?? ''))
            notes.push((language === 'en' ? "The schedule may be out of date." : 'Расписание может быть устаревшим.'))
          if (facts.unconfirmed && !window && !notes[0]?.includes('подгрупп'))
            notes.push((language === 'en' ? "Some class details are unverified." : 'Часть сведений о занятиях не подтверждена.'))
        }
        if (!duration)
          notes.push((language === 'en' ? "How long will you need for the task?" : 'Сколько времени тебе понадобится на задание?'))
        if (
          window &&
          (facts?.unconfirmed || facts?.stale || facts?.missingDays.length)
        )
          notes.push(
            (language === 'en' ? "The gaps are provisional. Check your current schedule and subgroup." : 'Окна предварительные: проверь актуальность расписания и свою подгруппу.'),
          )
      }
    }
    if (document) {
      if (!document.ok) notes.push((language === 'en' ? "The knowledge base is temporarily unavailable." : 'База знаний временно недоступна.'))
      else if (!document.value)
        notes.push(
          (language === 'en' ? "I couldn’t find a relevant verified guide." : 'В проверенной базе знаний не нашлось подходящей инструкции.'),
        )
      else {
        const ground = document.value
        blocks.push(...ground.metadata.blocks)
        sources.push(...ground.metadata.sources)
        Object.assign(context, {
          document: ground.metadata.context.document,
          documentIds: ground.metadata.context.documentIds,
        })
        notes.push(
          (language === 'en' ? "Open the guide for the original instructions. Check opening hours with the official source before using a gap in your schedule." : 'Порядок получения — в карточке инструкции. Уточни часы работы по официальному источнику: окно в расписании не подтверждает, что услуга доступна в это время.'),
        )
      }
    }
    if (travel) {
      if (!answer || !facts) return { text: language === 'en'
        ? 'I couldn’t read your timetable. Which building or room should I check?'
        : 'Не получилось прочитать расписание. Какой корпус или аудиторию проверить?' }
      if (!facts.lessons.length && !facts.stale && !facts.missingDays.length) return answer
      if (facts.stale || facts.missingDays.length || !facts.lessons.length) return {
        text: language === 'en'
          ? 'The timetable doesn’t confirm where to go. Which class or room should I check?'
          : 'Расписание не подтверждает, куда ехать. Какую пару или аудиторию проверить?',
        metadata: { blocks: [], sources, context },
      }
      notes.length = 0
      blocks.length = 0
    }
    if (
      facts &&
      (mode === 'next_campus' || mode === 'campus_day') &&
      facts.lessons.length
    ) {
      const ids = [
        ...new Set(
          facts.lessons.flatMap((row) =>
            lessonPlaces(row).flatMap(({ roomId }) => roomId ?? []),
          ),
        ),
      ]
      const namedRooms = new Map<string, string>()
      if (ids.length) {
        const result = await client
          .from('rooms')
          .select('id,buildings(code)')
          .in('id', ids)
          .abortSignal(signal)
        if (result.error)
          notes.push((language === 'en' ? "The room directory is temporarily unavailable." : 'Справочник аудиторий временно недоступен.'))
        else
          for (const row of result.data)
            if (row.buildings?.code) namedRooms.set(row.id, row.buildings.code)
        signal.throwIfAborted()
      }
      const location = campusContext(facts, namedRooms, mode === 'next_campus', language, Boolean(travel))
      if (location.note && (!travel || location.campuses.size === 0)) notes.push(location.note)
      if (travel && location.remote === facts.lessons.length) {
        notes.push(language === 'en' ? 'You don’t need to go to a campus.' : 'Ехать в корпус не нужно.')
      } else if (travel && (!location.campuses.size || location.unclear)) {
        notes.push(language === 'en' ? 'Which room should I check?' : 'Какую аудиторию проверить?')
      } else if (travel && location.campuses.size > 1) {
        notes.push(language === 'en' ? 'Classes are listed at several campuses. Open the corresponding map card for directions.' : 'Пары указаны в нескольких корпусах. Маршрут — в карточке нужного корпуса.')
        if (facts.unconfirmed) notes.push(language === 'en'
          ? 'Some subgroup assignments are unconfirmed. Which class should I check?'
          : 'Подгруппы указаны не для всех пар. Какую пару проверить?')
      } else if (travel) {
        notes.push(language === 'en' ? 'Open the campus card for the address and directions.' : 'Адрес и ссылка на маршрут — в карточке корпуса.')
      }
      for (const code of location.campuses) {
        const campus = campusAnswer({
          name: 'get_campus_details',
          query: code,
          all: false,
        }, language).metadata
        blocks.push(...(campus?.blocks ?? []))
        sources.push(...(campus?.sources ?? []))
      }
      if (location.campuses.size === 1)
        context.campus = [...location.campuses][0]
    }
    return {
      text: notes.join(' '),
      metadata: {
        blocks: blocks.slice(0, 8),
        sources: [
          ...new Map(sources.map((source) => [source.url, source])).values(),
        ],
        context,
      },
    }
  }
}
