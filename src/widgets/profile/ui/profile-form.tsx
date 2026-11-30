import { useState, useRef, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAuth, validName } from '@/features/auth'
import { scheduleQueries } from '@/entities/schedule'
import { getSupabaseClient } from '@/shared/api/supabase'
import { Button } from '@/shared/ui/button'
import { Input, Select } from '@/shared/ui/fields'
import { Skeleton, SkeletonStatus } from '@/shared/ui/skeleton'
import { GroupPicker } from './group-picker'

export function ProfileForm() {
  const auth = useAuth()
  const client = getSupabaseClient()
  const [name, setName] = useState(
    auth.profile?.display_name ??
      (typeof auth.user?.user_metadata.display_name === 'string'
        ? auth.user.user_metadata.display_name.slice(0, 120)
        : ''),
  )
  const [group, setGroup] = useState(auth.profile?.group_id ?? '')
  const [subgroup, setSubgroup] = useState(auth.profile?.subgroup_id ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const inFlight = useRef(false)
  const userId = auth.user?.id
  const groups = useQuery({
    ...scheduleQueries.groups(userId ?? ''),
    enabled: Boolean(client && userId),
    staleTime: 60_000,
  })
  const subgroups = useQuery({
    queryKey: ['profile-subgroups', userId, group],
    enabled: Boolean(client && group && userId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client!
        .from('academic_subgroups')
        .select('id,code')
        .eq('group_id', group)
        .order('code')
        .abortSignal(signal)
      if (error) throw error
      return data
    },
  })
  const groupValid = groups.data?.some((item) => item.id === group)
  const subGroupValid =
    !subgroup || subgroups.data?.some((item) => item.id === subgroup)

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (inFlight.current || !client || !userId) return
    setSaved(false)
    setError('')
    if (!validName(name)) return setError('Введите имя длиной до 120 символов.')
    if (!groupValid || !subGroupValid)
      return setError('Выберите группу и допустимую подгруппу.')
    inFlight.current = true
    setSaving(true)
    try {
      const { error } = await client
        .from('profiles')
        .update({
          display_name: name.trim(),
          group_id: group,
          subgroup_id: subgroup || null,
        })
        .eq('id', userId)
        .select('id')
        .single()
      if (error) throw error
      const refreshed = await auth.refreshProfile()
      if (refreshed.isError) throw new Error('Профиль не обновился')
      setSaved(true)
    } catch {
      setError('Не удалось сохранить профиль. Повторите попытку.')
    } finally {
      inFlight.current = false
      setSaving(false)
    }
  }

  return (
    <form
      className="mt-4 space-y-4"
      aria-busy={saving}
      noValidate
      onSubmit={(event) => void save(event)}
    >
      {error && (
        <p
          role="alert"
          className="rounded-md bg-destructive-surface p-3 text-destructive"
        >
          {error}
        </p>
      )}
      {saved && (
        <p
          role="status"
          className="motion-notice rounded-md bg-success-surface p-3 text-success"
        >
          Профиль сохранён.
        </p>
      )}
      {groups.isError && (
        <>
          <p role="alert">Не удалось загрузить справочник групп.</p>
          <Button onClick={() => void groups.refetch()}>Повторить</Button>
        </>
      )}
      {groups.data && !groups.data.length && (
        <p>В справочнике пока нет учебных групп.</p>
      )}
      <fieldset disabled={saving} className="grid min-w-0 gap-3">
        <label className="grid gap-1">
          Отображаемое имя
          <Input
            aria-invalid={Boolean(error && !validName(name))}
            required
            maxLength={120}
            autoComplete="name"
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              setSaved(false)
            }}
          />
        </label>
        {groups.isPending && (
          <SkeletonStatus label="Загружаем группы…" className="min-w-0">
            <Skeleton className="mb-1 h-6 w-36" />
            {group && <Skeleton className="mb-2 h-5 w-32" />}
            <Skeleton className="h-11" />
            <Skeleton className="my-2 h-5 w-32" />
            <div className="grid h-44 grid-cols-2 gap-1 overflow-hidden rounded-lg border border-border p-1 sm:grid-cols-3">
              {Array.from({ length: 9 }, (_, index) => (
                <Skeleton key={index} className="m-auto h-5 w-2/3" />
              ))}
            </div>
          </SkeletonStatus>
        )}
        {groups.data && (
          <GroupPicker
            groups={groups.data}
            value={group}
            onChange={(value) => {
              setGroup(value)
              setSubgroup('')
              setSaved(false)
            }}
          />
        )}
        {group && subgroups.isPending && (
          <SkeletonStatus label="Загружаем подгруппы…" className="grid gap-1">
            <Skeleton className="h-6 w-24" />
            <Skeleton className="h-11" />
          </SkeletonStatus>
        )}
        {group && subgroups.isError && (
          <p role="alert">
            Подгруппы недоступны.{' '}
            <Button variant="outline" onClick={() => void subgroups.refetch()}>
              Повторить
            </Button>
          </p>
        )}
        {group &&
          !subgroups.isPending &&
          ((subgroups.data?.length ?? 0) > 0 || subgroup) && (
            <label className="motion-reveal grid gap-1">
              Подгруппа
              <Select
                value={subgroup}
                onChange={(e) => {
                  setSubgroup(e.target.value)
                  setSaved(false)
                }}
              >
                <option value="">Без подгруппы</option>
                {subgroups.data?.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.code}
                  </option>
                ))}
                {subgroup &&
                  !subgroups.data?.some((item) => item.id === subgroup) && (
                    <option value={subgroup}>Текущая подгруппа</option>
                  )}
              </Select>
            </label>
          )}
        {group && subgroups.data?.length === 0 && !subgroup && (
          <p className="text-sm text-muted-foreground">Подгруппа не указана.</p>
        )}
        <Button type="submit" disabled={!groupValid || !subGroupValid}>
          {saving ? 'Сохраняем…' : 'Сохранить профиль'}
        </Button>
      </fieldset>
    </form>
  )
}
