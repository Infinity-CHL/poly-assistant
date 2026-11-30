import { dataApiError } from '../../../shared/api/query-errors.ts'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/shared/api/database.types'
import { matchesDocument } from '../model/search.ts'

export interface KnowledgeFilter {
  category?: string
  limit?: number
  offset?: number
}

export function createKnowledgeReader(
  client: SupabaseClient<Database>,
  signal?: AbortSignal,
) {
  async function list(filter: KnowledgeFilter = {}) {
    const { category, limit = 30, offset = 0 } = filter
    if (
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100 ||
      !Number.isSafeInteger(offset) ||
      offset < 0
    ) {
      throw new RangeError('Некорректное окно списка')
    }
    const query = client.from('knowledge_documents').select()
    if (signal) query.abortSignal(signal)
    if (category) query.eq('category', category)
    const { data, error, status } = await query
      .order('title')
      .order('id')
      .range(offset, offset + limit - 1)
    if (error) throw dataApiError(error, status)
    return data
  }

  return {
    list: (filter?: KnowledgeFilter) => list(filter),

    async byId(id: string) {
      const query = client.from('knowledge_documents').select().eq('id', id)
      if (signal) query.abortSignal(signal)
      const { data, error, status } = await query.maybeSingle()
      if (error) throw dataApiError(error, status)
      return data
    },

    async search(value: string, filter: KnowledgeFilter = {}) {
      const { category, limit = 30, offset = 0 } = filter
      if (
        !Number.isInteger(limit) ||
        limit < 1 ||
        limit > 100 ||
        !Number.isSafeInteger(offset) ||
        offset < 0
      )
        throw new RangeError('Некорректное окно списка')
      if (!value.trim()) return []
      const matches = []
      const pageSize = 100
      for (let start = 0; ; start += pageSize) {
        const page = await list({ category, offset: start, limit: pageSize })
        matches.push(
          ...page.filter((document) => matchesDocument(document, value)),
        )
        if (matches.length >= offset + limit || page.length < pageSize) break
      }
      return matches.slice(offset, offset + limit)
    },

    async source(id: string) {
      const { data, error, status } = await client
        .from('knowledge_documents')
        .select(
          'source_id,source_title,source_url,source_publisher,source_section',
        )
        .eq('id', id)
        .maybeSingle()
      if (error) throw dataApiError(error, status)
      return data
    },

    async lastVerified(id: string) {
      const { data, error, status } = await client
        .from('knowledge_documents')
        .select('verified_on')
        .eq('id', id)
        .maybeSingle()
      if (error) throw dataApiError(error, status)
      return data?.verified_on ?? null
    },
  }
}
