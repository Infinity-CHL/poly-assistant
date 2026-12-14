import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../../src/shared/api/database.types.ts'
import type { AssistantMetadata } from '../../../src/shared/lib/assistant-response.ts'
import { createScheduleReader } from '../../../src/entities/schedule/api/reader.ts'
import {
  scheduleIntent,
  type ScheduleIntent,
} from './intent.ts'
import {
  runScheduleTool,
  type ScheduleAnswer,
  type LessonSelection,
} from './tools.ts'

export async function studentSchedule(
  client: SupabaseClient<Database>,
  owner: string,
  signal: AbortSignal,
) {
  const profile = await client
    .from('profiles')
    .select('group_id,subgroup_id')
    .eq('id', owner)
    .abortSignal(signal)
    .maybeSingle()
  if (profile.error) throw profile.error
  const groupId = profile.data?.group_id
  if (!groupId) return undefined
  const group = await client
    .from('academic_groups')
    .select('code')
    .eq('id', groupId)
    .abortSignal(signal)
    .maybeSingle()
  if (group.error) throw group.error
  if (!group.data?.code) return undefined
  // PostgREST RLS grants only active guests this reserved group's schedule.
  if (groupId === '7e21ed94-6223-492c-accc-79f15fdfa1e1' && group.data.code === 'DEMO-01')
    return { groupId, group: group.data.code, demo: true }
  if (/^(?:DEMO|FIXTURE)-/i.test(group.data.code)) return undefined
  const candidate = profile.data?.subgroup_id
  if (!candidate) return { groupId, group: group.data.code }
  const subgroup = await client
    .from('academic_subgroups')
    .select('id')
    .eq('group_id', groupId)
    .eq('id', candidate)
    .abortSignal(signal)
    .maybeSingle()
  if (subgroup.error) throw subgroup.error
  return { groupId, group: group.data.code, subgroupId: subgroup.data?.id }
}

export function createScheduleIntelligence(
  url: URL,
  publishableKey: string,
) {
  return async function (
    owner: string,
    token: string,
    query: string,
    signal: AbortSignal,
    previous?: AssistantMetadata['context'],
    reference?: { intent: ScheduleIntent; selection?: LessonSelection },
    language: 'ru' | 'en' = 'ru',
  ): Promise<ScheduleAnswer | undefined> {
    const now = new Date()
    const intent = reference?.intent ?? scheduleIntent(query, now, previous)
    if (!intent) return undefined
    const client = createClient<Database>(url.href, publishableKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      accessToken: async () => token,
      db: { retry: false },
    })

    try {
      if (intent === 'clarify')
        return {
          text: (language === 'en' ? "Which date or day of the week? I use the academic group in your profile." : 'Уточни дату или день недели. Сейчас я показываю расписание группы из твоего профиля.'),
        }

      const student = await studentSchedule(client, owner, signal)
      if (intent.args.group && student?.group !== intent.args.group) {
        const group = await client.from('academic_groups').select('id')
          .eq('code', intent.args.group).abortSignal(signal).maybeSingle()
        if (group.error) throw group.error
        return { text: group.data
          ? language === 'en'
            ? 'I can only show the timetable for your profile group.'
            : 'Могу показать расписание только группы из твоего профиля.'
          : language === 'en'
            ? 'I couldn’t find that group in the catalog. Check the group number.'
            : 'Не нашёл эту группу в каталоге. Проверь номер группы.',
        }
      }
      if (!student)
        return {
          text: (language === 'en' ? "Choose an academic group in your profile to view its schedule." : 'Чтобы я мог показать расписание, выбери учебную группу в профиле.'),
          metadata: {
            blocks: [
              {
                type: 'schedule',
                title: (language === 'en' ? "Choose an academic group" : 'Выбрать учебную группу'),
                href: '/profile',
              },
            ],
            sources: [],
            context: {},
          },
        }

      signal.throwIfAborted()
      return await runScheduleTool(
        createScheduleReader(client, signal),
        intent.name,
        intent.args,
        student,
        now,
        reference?.selection,
        false,
        language,
      )
    } catch {
      signal.throwIfAborted()
      return {
        text: (language === 'en' ? "I couldn’t load the schedule. Try again later or open Classes." : 'Не удалось загрузить расписание из-за сбоя подключения. Попробуй чуть позже или открой раздел «Пары».'),
      }
    }
  }
}
