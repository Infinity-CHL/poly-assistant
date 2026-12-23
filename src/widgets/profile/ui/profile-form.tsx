import { useTranslation } from 'react-i18next'
import { useBlockAppUpdate } from '@/shared/lib/update-safety'
import { useId, useState, useRef, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/features/auth'
import {
  normalizeProfileName,
  profileNameLimit,
  profileNameMessage,
} from '@/shared/lib/profile-name'
import { readUuid } from '@/shared/lib/data-validation'
import { subgroupNumber } from '@/shared/lib/schedule-subgroups'
import { scheduleQueries } from '@/entities/schedule'
import { getSupabaseClient } from '@/shared/api/supabase'
import { Button } from '@/shared/ui/button'
import { Input, Select } from '@/shared/ui/fields'
import { Skeleton, SkeletonStatus } from '@/shared/ui/skeleton'
import { FormNotice } from '@/shared/ui/states'
import { GroupPicker } from './group-picker'
import { useProfileSubgroups } from '../model/use-profile-subgroups'

export function ProfileForm({ onboarding = false }: { onboarding?: boolean }) {
  const { t: localT } = useTranslation('auth')
  const auth = useAuth()
  const cache = useQueryClient()
  const client = getSupabaseClient()
  const storedName = auth.profile?.display_name ?? null
  const metadata = auth.user?.user_metadata
  const proposedName = metadata?.display_name ?? (onboarding ? metadata?.full_name : undefined)
  const [name, setName] = useState(
    storedName ??
      (typeof proposedName === 'string'
        ? (normalizeProfileName(proposedName) ?? '')
        : ''),
  )
  const legacyName =
    storedName !== null && normalizeProfileName(storedName) === null
  const [group, setGroup] = useState(auth.profile?.group_id ?? '')
  const [subgroup, setSubgroup] = useState(auth.profile?.subgroup_id ?? '')
  const [saving, setSaving] = useState(false)
  useBlockAppUpdate(
    saving ||
      (auth.profile !== null &&
        (name !== (auth.profile.display_name ?? '') ||
          group !== (auth.profile.group_id ?? '') ||
          subgroup !== (auth.profile.subgroup_id ?? ''))),
  )
  const [error, setError] = useState('')
  const [errorField, setErrorField] = useState<'name' | 'group' | 'subgroup'>()
  const errorId = useId()
  const nameHintId = useId()
  const [saved, setSaved] = useState(false)
  const inFlight = useRef(false)
  const userId = auth.user?.id
  const groups = useQuery({
    ...scheduleQueries.groups(userId ?? ''),
    enabled: Boolean(client && userId),
    staleTime: 60_000,
  })
  const subgroups = useProfileSubgroups(group)
  const groupValid = Boolean(
    readUuid(group) && groups.data?.some((item) => item.id === group),
  )
  const subGroupValid =
    !subgroup ||
    Boolean(
      readUuid(subgroup) &&
      subgroups.data?.some((item) => item.id === subgroup),
    )

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (inFlight.current || !client || !userId) return
    setSaved(false)
    setError('')
    setErrorField(undefined)
    const normalizedName = normalizeProfileName(name)
    // Keep an unchanged legacy name when the student only edits their group.
    const groupChanged =
      group !== auth.profile?.group_id ||
      (subgroup || null) !== auth.profile?.subgroup_id
    const keepLegacyName =
      legacyName &&
      name === storedName &&
      groupChanged &&
      Boolean(auth.profile?.group_id)
    if (!normalizedName && !keepLegacyName) {
      setErrorField('name')
      return setError(profileNameMessage)
    }
    if (!groupValid) {
      setErrorField('group')
      return setError(
        groups.isError
          ? localT('groupDirectoryError')
          : localT('selectGroupHint'),
      )
    }
    if (!subGroupValid) {
      setErrorField('subgroup')
      return setError(
        subgroups.isError
          ? localT('subgroupDirectoryError')
          : localT('selectSubgroupHint'),
      )
    }
    inFlight.current = true
    setSaving(true)
    try {
      const { data, error } = await client
        .from('profiles')
        .update({
          ...(normalizedName !== null ? { display_name: normalizedName } : {}),
          group_id: group,
          subgroup_id: subgroup || null,
        })
        .eq('id', userId)
        .select('display_name,group_id,subgroup_id')
        .single()
      if (error) throw error
      const key = ['profile', userId]
      if (!cache.getQueryData(key)) return
      await cache.cancelQueries({ queryKey: key, exact: true })
      cache.setQueryData<typeof auth.profile>(key, (previous) =>
        previous ? { ...previous, ...data } : undefined,
      )
      if (groupChanged)
        void cache.invalidateQueries({
          queryKey: ['schedule', userId],
          predicate: ({ queryKey }) => queryKey[2] !== 'groups',
        })
      if (data.display_name) setName(data.display_name)
      setSaved(true)
    } catch (problem) {
      if (
        problem &&
        typeof problem === 'object' &&
        'message' in problem &&
        problem.message === 'poly_invalid_profile_name'
      ) {
        setErrorField('name')
        setError(profileNameMessage)
        return
      }
      setError(localT('saveProfileError'))
    } finally {
      inFlight.current = false
      setSaving(false)
    }
  }

  return (
    <form
      className="space-y-4"
      aria-busy={saving}
      noValidate
      onSubmit={(event) => void save(event)}
    >
      <fieldset disabled={saving} className="grid min-w-0 gap-3">
        <label className="grid gap-1">
          {localT('displayName')}
          <Input
            aria-invalid={errorField === 'name' || undefined}
            aria-describedby={
              errorField === 'name'
                ? errorId
                : legacyName
                  ? nameHintId
                  : undefined
            }
            required
            maxLength={profileNameLimit * 2}
            autoComplete="name"
            value={name}
            onChange={(e) => {
              if (errorField === 'name') {
                setErrorField(undefined)
                setError('')
              }
              setName(e.target.value)
              setSaved(false)
            }}
          />
          {legacyName && (
            <span id={nameHintId} className="text-sm text-muted-foreground">
              {localT('legacyName')}
            </span>
          )}
        </label>
        <GroupPicker
          groups={groups.data}
          value={group}
          loading={groups.isPending}
          failed={groups.isError}
          errorId={errorField === 'group' ? errorId : undefined}
          retry={() => void groups.refetch()}
          onChange={(value) => {
            if (errorField === 'group' || errorField === 'subgroup') {
              setErrorField(undefined)
              setError('')
            }
            setGroup(value)
            setSubgroup('')
            setSaved(false)
          }}
        />
        {group && subgroups.isPending && (
          <SkeletonStatus
            label={localT('loadingSubgroups')}
            className="grid gap-1"
          >
            <Skeleton className="h-6 w-24" />
            <Skeleton className="h-11" />
          </SkeletonStatus>
        )}
        {group && subgroups.isError && (
          <p role="alert">
            {localT('subgroupsUnavailable')}{' '}
            <Button variant="outline" onClick={() => void subgroups.refetch()}>
              {localT('retry')}
            </Button>
          </p>
        )}
        {group && !subgroups.isPending && (!subgroups.isError || subgroup) && (
            <label className="motion-reveal grid gap-1">
              {localT('subgroup')}
              <Select
                aria-invalid={errorField === 'subgroup' || undefined}
                aria-describedby={
                  errorField === 'subgroup' ? errorId : undefined
                }
                value={subgroup}
                onChange={(e) => {
                  if (errorField === 'subgroup') {
                    setErrorField(undefined)
                    setError('')
                  }
                  setSubgroup(e.target.value)
                  setSaved(false)
                }}
              >
                <option value="">{localT('noSubgroup')}</option>
                {subgroups.data?.map((item) => (
                  <option key={item.id} value={item.id}>
                    {subgroupNumber(item.code) === '1' ? localT('subgroupFirst')
                      : subgroupNumber(item.code) === '2' ? localT('subgroupSecond') : item.code}
                  </option>
                ))}
                {subgroup &&
                  !subgroups.data?.some((item) => item.id === subgroup) && (
                    <option value={subgroup}>
                      {localT('currentSubgroup')}
                    </option>
                  )}
              </Select>
            </label>
          )}
        {group && subgroups.data?.length === 0 && !subgroup && (
          <p className="text-sm text-muted-foreground">
            {localT('subgroupMissing')}
          </p>
        )}
        {error && <FormNotice tone="error" id={errorId}>{error}</FormNotice>}
        <Button
          type="submit"
          className="mt-2 w-full"
          loading={saving}
          disabled={
            groups.isPending || (Boolean(subgroup) && subgroups.isPending)
          }
        >
          {saving ? localT('saving') : localT('saveProfile')}
        </Button>
        {saved && <FormNotice tone="success">{localT('profileSaved')}</FormNotice>}
      </fieldset>
    </form>
  )
}
