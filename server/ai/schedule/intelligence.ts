import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../../src/shared/api/database.types.ts'
import { readAssistantMetadata } from '../../../src/shared/lib/assistant-response.ts'
import { createScheduleReader } from '../../../src/entities/schedule/api/reader.ts'
import {
  scheduleIntent,
  validateScheduleArgs,
  type ScheduleArgs,
} from './intent.ts'
import { scheduleFunction } from './function.ts'
import { runScheduleTool, type ScheduleAnswer } from './tools.ts'

type Provider = {
  selectScheduleFunction(
    model: string,
    definition: ReturnType<typeof scheduleFunction>,
    args: ScheduleArgs,
    signal: AbortSignal,
  ): Promise<{ name: unknown; args: unknown } | undefined>
}

async function studentSchedule(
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
  if (!group.data?.code || /^(?:DEMO|FIXTURE)-/i.test(group.data.code))
    return undefined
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
  provider: Provider,
  model: string,
) {
  return async function (
    owner: string,
    token: string,
    chatId: string,
    query: string,
    signal: AbortSignal,
  ): Promise<ScheduleAnswer | undefined> {
    const now = new Date()
    const follow =
      /^(?:а\s+)?(?:сегодня|завтра|послезавтра)[?!.\s]*$/iu.test(
        query.trim(),
      ) ||
      /во\s+сколько|когда.{0,22}(?:втор|трет|четверт|пят|шест|седьм|восьм)/iu.test(
        query,
      )
    let intent = scheduleIntent(query, now)
    if (!intent && !follow) return undefined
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
      if (follow) {
        const previous = await client
          .from('chat_messages')
          .select('assistant_metadata')
          .eq('chat_id', chatId)
          .eq('role', 'assistant')
          .eq('status', 'completed')
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .limit(1)
          .abortSignal(signal)
          .maybeSingle()
        if (previous.error) throw previous.error
        intent = scheduleIntent(
          query,
          now,
          readAssistantMetadata(previous.data?.assistant_metadata)?.context,
        )
      }
      if (!intent) return undefined
      if (intent === 'clarify')
        return {
          text: 'Уточни дату или день недели. Сейчас я показываю расписание группы из твоего профиля.',
        }

      const student = await studentSchedule(client, owner, signal)
      if (!student)
        return {
          text: 'Чтобы я мог показать расписание, выбери учебную группу в профиле.',
          metadata: {
            blocks: [
              {
                type: 'schedule',
                title: 'Выбрать учебную группу',
                href: '/profile',
              },
            ],
            sources: [],
            context: {},
          },
        }

      // GigaChat sees a single allowlisted function and dates, never the profile, user ID or JWT.
      const timeout = AbortSignal.any([signal, AbortSignal.timeout(8_000)])
      const candidate = await provider
        .selectScheduleFunction(
          model,
          scheduleFunction(intent.name, intent.args),
          intent.args,
          timeout,
        )
        .catch(() => undefined)
      signal.throwIfAborted()
      const args =
        candidate?.name === intent.name
          ? validateScheduleArgs(candidate.args, intent.args)
          : undefined
      return await runScheduleTool(
        createScheduleReader(client, signal),
        intent.name,
        args ?? intent.args,
        student,
        now,
      )
    } catch {
      signal.throwIfAborted()
      return {
        text: 'Не удалось загрузить расписание из-за сбоя подключения. Попробуй чуть позже или открой раздел «Пары».',
      }
    }
  }
}
