import { queryOptions } from '@tanstack/react-query'
import { getSupabaseClient } from '@/shared/api/supabase'
import { createKnowledgeReader, type KnowledgeFilter } from './reader'

function reader() {
  const client = getSupabaseClient()
  if (!client) throw new Error('Supabase не настроен')
  return createKnowledgeReader(client)
}

export const knowledgeQueries = {
  list: (filter: KnowledgeFilter = {}) =>
    queryOptions({
      queryKey: ['knowledge', 'list', filter],
      queryFn: () => reader().list(filter),
    }),
  byId: (id: string) =>
    queryOptions({
      queryKey: ['knowledge', 'document', id],
      queryFn: () => reader().byId(id),
    }),
  search: (query: string, filter: KnowledgeFilter = {}) =>
    queryOptions({
      queryKey: ['knowledge', 'search', query, filter],
      queryFn: () => reader().search(query, filter),
    }),
  source: (id: string) =>
    queryOptions({
      queryKey: ['knowledge', 'source', id],
      queryFn: () => reader().source(id),
    }),
  lastVerified: (id: string) =>
    queryOptions({
      queryKey: ['knowledge', 'verified', id],
      queryFn: () => reader().lastVerified(id),
    }),
}
