import { requireSupabaseClient } from '@/shared/api/supabase'
import { dataApiError } from '@/shared/api/query-errors'

const bucket = 'profile-avatars'

export const avatarKey = (owner: string, path: string | null) =>
  ['profile-avatar', owner, path] as const

export async function downloadAvatar(path: string, signal: AbortSignal) {
  const { data, error } = await requireSupabaseClient()
    .storage.from(bucket)
    .download(path, {}, { cache: 'no-store', signal })
  if (error) throw error
  return data
}

export async function updateAvatar(
  owner: string,
  current: string | null,
  photo: Blob | null,
) {
  const client = requireSupabaseClient()
  const storage = client.storage.from(bucket)
  const next = photo ? owner + '/' + crypto.randomUUID() + '.jpg' : null

  if (photo && next) {
    const { error } = await storage.upload(next, photo, {
      contentType: 'image/jpeg',
      cacheControl: '0',
      upsert: false,
    })
    if (error) throw error
  }

  const update = client
    .from('profiles')
    .update({ avatar_path: next })
    .eq('id', owner)
  const result = await (
    current ? update.eq('avatar_path', current) : update.is('avatar_path', null)
  )
    .select('avatar_path')
    .maybeSingle()
  if (!result.data) {
    // When the response is lost, the update may have committed. Verify before cleanup.
    const latest = await client
      .from('profiles')
      .select('avatar_path')
      .eq('id', owner)
      .maybeSingle()
    if (latest.error || !latest.data || latest.data.avatar_path !== next) {
      // RLS also protects a file currently referenced by the profile.
      if (next && latest.data)
        await storage.remove([next]).catch(() => undefined)
      if (result.error) throw dataApiError(result.error, result.status)
      throw new Error('Профиль изменился. Обновите страницу и повторите.')
    }
  }

  let cleanupFailed = false
  if (current) {
    cleanupFailed = await storage.remove([current]).then(
      ({ error }) => Boolean(error),
      () => true,
    )
  }
  return { path: next, cleanupFailed }
}
