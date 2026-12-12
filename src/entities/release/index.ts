import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getSupabaseClient, requireSupabaseClient } from '@/shared/api/supabase'
import {
  compareReleaseVersions,
  isReleaseVersion,
  parseReleaseNotes,
  type ReleaseNotes,
} from '@/shared/lib/release-version'
import base from '../../../releases/published/0.1.1.json'
import candidate from '../../../releases/candidate.json'
import englishCandidate from '../../../releases/candidate.en.json'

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

export function localizedRelease(release: AppRelease, language?: string) {
  if (language === 'en' && release.version === englishCandidate.version &&
    release.version === candidate.version && release.summary === candidate.summary)
    return { ...release, summary: englishCandidate.summary, notes: englishCandidate.notes, translated: true }
  return { ...release, translated: false }
}

async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const result: T[] = []
  const size = 100
  for (let from = 0; ; from += size) {
    const { data, error } = await page(from, from + size - 1)
    if (error) throw error
    if (!data) return result
    result.push(...data)
    if (data.length < size) return result
  }
}

export function useReleases() {
  const query = useQuery({
    queryKey: publishedKey,
    enabled: Boolean(getSupabaseClient()),
    refetchInterval: 5 * 60_000,
    queryFn: async ({ signal }) => {
      const client = requireSupabaseClient()
      const data = await readAll((from, to) => client
        .from('app_releases')
        .select('*')
        .order('published_at', { ascending: false })
        .order('version')
        .range(from, to)
        .abortSignal(signal))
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
    ready: query.data !== undefined || !getSupabaseClient(),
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
      const client = requireSupabaseClient()
      const data = await readAll((from, to) => client
        .from('app_release_reads')
        .select('version')
        .eq('owner_id', owner!)
        .order('version')
        .range(from, to)
        .abortSignal(signal))
      return data.map(({ version }) => version)
    },
  })
  const read = useMutation({
    mutationFn: async (versions: string | string[]) => {
      if (!owner) return
      const rows = Array.isArray(versions) ? versions.map((version) => ({ owner_id: owner, version })) : { owner_id: owner, version: versions }
      if (Array.isArray(rows) && !rows.length) return
      const { error } = await requireSupabaseClient()
        .from('app_release_reads')
        .upsert(
          rows,
          { onConflict: 'owner_id,version', ignoreDuplicates: true },
        )
      if (error) throw error
    },
    onSuccess: () => cache.invalidateQueries({ queryKey: key }),
  })
  return {
    seen: query.data,
    ready: query.data !== undefined,
    unavailable: query.isError && !query.data,
    markRead: (version: string) => read.mutate(version),
    markAllRead: (versions: string[]) => read.mutateAsync(versions),
    error: read.isError,
  }
}
