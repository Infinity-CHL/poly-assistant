import {
  maxSavedChats,
  maxSavedMessages,
  readChatSummaries,
  readTranscript,
} from '@/shared/lib/chat-data'
import { readText, readUuid } from '@/shared/lib/data-validation'
import { requireSupabaseClient } from '@/shared/api/supabase'
import { dataApiError } from '@/shared/api/query-errors'

export async function listChats(ownerId: string, signal: AbortSignal) {
  const { data, error, status } = await requireSupabaseClient()
    .from('chats')
    .select('id,title,updated_at')
    .eq('owner_id', ownerId)
    .order('updated_at', { ascending: false })
    .order('id')
    .limit(maxSavedChats)
    .abortSignal(signal)
  if (error) throw dataApiError(error, status)
  return readChatSummaries(data)
}

export async function loadChat(
  ownerId: string,
  chatId: string,
  signal: AbortSignal,
) {
  const id = readUuid(chatId)
  if (!id || !readUuid(ownerId)) return null
  const client = requireSupabaseClient()
  const chat = await client
    .from('chats')
    .select('id')
    .eq('owner_id', ownerId)
    .eq('id', id)
    .abortSignal(signal)
    .maybeSingle()
  if (chat.error) throw dataApiError(chat.error, chat.status)
  if (!chat.data) return null
  const fields = 'id,role,content,status,reply_to,created_at'
  const query = await client
    .from('chat_messages')
    .select('id,role,content,status,reply_to,created_at,assistant_metadata')
    .eq('chat_id', id)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(maxSavedMessages)
    .abortSignal(signal)
  if (!query.error) return readTranscript(query.data).reverse()
  if (!['42703', 'PGRST204'].includes(query.error.code))
    throw dataApiError(query.error, query.status)
  // Old databases still support text-only history until the metadata migration is applied.
  const legacy = await client
    .from('chat_messages')
    .select(fields)
    .eq('chat_id', id)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(maxSavedMessages)
    .abortSignal(signal)
  if (legacy.error) throw dataApiError(legacy.error, legacy.status)
  return readTranscript(legacy.data).reverse()
}

export async function renameChat(
  ownerId: string,
  chatId: string,
  title: string,
) {
  const name = readText(title, 240)
  if (!readUuid(ownerId) || !readUuid(chatId) || !name)
    throw new Error('Проверь название диалога и повтори.')
  const { data, error } = await requireSupabaseClient()
    .from('chats')
    .update({ title: name })
    .eq('owner_id', ownerId)
    .eq('id', chatId)
    .select('id')
    .maybeSingle()
  if (error || !data) throw new Error('Не удалось переименовать диалог.')
}

export async function deleteChat(ownerId: string, chatId: string) {
  if (!readUuid(ownerId) || !readUuid(chatId))
    throw new Error('Диалог недоступен.')
  const { data, error } = await requireSupabaseClient()
    .from('chats')
    .delete()
    .eq('owner_id', ownerId)
    .eq('id', chatId)
    .select('id')
    .maybeSingle()
  if (error || !data) throw new Error('Не удалось удалить диалог.')
}
