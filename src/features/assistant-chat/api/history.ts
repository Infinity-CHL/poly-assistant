import { readAssistantMetadata } from '@/shared/lib/assistant-response'
import { requireSupabaseClient } from '@/shared/api/supabase'
import { dataApiError } from '@/shared/api/query-errors'

export async function listChats(ownerId: string, signal: AbortSignal) {
  const { data, error, status } = await requireSupabaseClient()
    .from('chats')
    .select('id,title,updated_at')
    .eq('owner_id', ownerId)
    .order('updated_at', { ascending: false })
    .order('id')
    .limit(50)
    .abortSignal(signal)
  if (error) throw dataApiError(error, status)
  return data
}

export async function loadChat(
  ownerId: string,
  chatId: string,
  signal: AbortSignal,
) {
  const client = requireSupabaseClient()
  const chat = await client
    .from('chats')
    .select('id')
    .eq('owner_id', ownerId)
    .eq('id', chatId)
    .abortSignal(signal)
    .maybeSingle()
  if (chat.error) throw dataApiError(chat.error, chat.status)
  if (!chat.data) return null
  const fields = 'id,role,content,status,reply_to,created_at'
  const query = await client
    .from('chat_messages')
    .select('id,role,content,status,reply_to,created_at,assistant_metadata')
    .eq('chat_id', chatId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(200)
    .abortSignal(signal)
  if (!query.error) {
    return query.data
      .reverse()
      .map(({ assistant_metadata, ...message }) => ({
        ...message,
        metadata: readAssistantMetadata(assistant_metadata),
      }))
  }
  if (!['42703', 'PGRST204'].includes(query.error.code))
    throw dataApiError(query.error, query.status)
  // Old databases still support text-only history until the metadata migration is applied.
  const legacy = await client
    .from('chat_messages')
    .select(fields)
    .eq('chat_id', chatId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(200)
    .abortSignal(signal)
  if (legacy.error) throw dataApiError(legacy.error, legacy.status)
  return legacy.data
    .reverse()
    .map((message) => ({ ...message, metadata: undefined }))
}

export async function renameChat(
  ownerId: string,
  chatId: string,
  title: string,
) {
  const { data, error } = await requireSupabaseClient()
    .from('chats')
    .update({ title })
    .eq('owner_id', ownerId)
    .eq('id', chatId)
    .select('id')
    .maybeSingle()
  if (error || !data) throw new Error('Не удалось переименовать диалог.')
}

export async function deleteChat(ownerId: string, chatId: string) {
  const { data, error } = await requireSupabaseClient()
    .from('chats')
    .delete()
    .eq('owner_id', ownerId)
    .eq('id', chatId)
    .select('id')
    .maybeSingle()
  if (error || !data) throw new Error('Не удалось удалить диалог.')
}
