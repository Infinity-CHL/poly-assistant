import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getSupabaseClient, requireSupabaseClient } from '@/shared/api/supabase'
import {
  compareReleaseVersions,
  isReleaseVersion,
  parseReleaseNotes,
  type ReleaseNotes,
} from '@/shared/lib/release-version'
import base from '../../../releases/published/0.1.1.json'

export type AppRelease = {
  version: string
  sha: string | null
  title: string
  summary: string
  beta: boolean
  published_at: string | null
  notes: ReleaseNotes
}

const publishedKey = ['app-releases'] as const
const receiptKey = (owner: string) => ['app-release-reads', owner] as const

export function useReleases() {
  const query = useQuery({
    queryKey: publishedKey,
    enabled: Boolean(getSupabaseClient()),
    refetchInterval: 5 * 60_000,
    queryFn: async ({ signal }) => {
      const { data, error } = await requireSupabaseClient()
        .from('app_releases')
        .select('*')
        .order('published_at', { ascending: false })
        .abortSignal(signal)
        .limit(100)
      if (error) throw error
      return data.flatMap((row): AppRelease[] => {
        const notes = parseReleaseNotes(row.notes)
        return isReleaseVersion(row.version) &&
          notes &&
          /^[a-f0-9]{40}$/.test(row.sha)
          ? [{ ...row, notes }]
          : []
      })
    },
  })
  const releases = [...(query.data ?? [])]
  if (!releases.some((entry) => entry.version === base.version))
    releases.push({ ...base, sha: null, published_at: null })
  releases.sort((a, b) => compareReleaseVersions(b.version, a.version))
  return {
    releases,
    latest: releases[0]!,
    unavailable: query.isError && !query.data,
  }
}

export function useReleaseReceipts(owner?: string) {
  const cache = useQueryClient()
  const key = receiptKey(owner ?? '')
  const query = useQuery({
    queryKey: key,
    enabled: Boolean(owner && getSupabaseClient()),
    queryFn: async ({ signal }) => {
      const { data, error } = await requireSupabaseClient()
        .from('app_release_reads')
        .select('version')
        .eq('owner_id', owner!)
        .abortSignal(signal)
      if (error) throw error
      return data.map(({ version }) => version)
    },
  })
  const read = useMutation({
    mutationFn: async (version: string) => {
      if (!owner) return
      const { error } = await requireSupabaseClient()
        .from('app_release_reads')
        .upsert(
          { owner_id: owner, version },
          { onConflict: 'owner_id,version', ignoreDuplicates: true },
        )
      if (error) throw error
    },
    onSuccess: () => cache.invalidateQueries({ queryKey: key }),
  })
  return {
    seen: query.data,
    ready: query.isSuccess,
    markRead: read.mutate,
    error: read.isError,
  }
}
