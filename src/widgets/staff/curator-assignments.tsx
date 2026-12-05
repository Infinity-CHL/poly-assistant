import { useId, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { scheduleQueries } from '@/entities/schedule'
import { curatorAssignmentsQuery, setCuratorAssignment } from '@/entities/staff'
import { Button } from '@/shared/ui/button'
import { Input } from '@/shared/ui/fields'
import { MotionDialog } from '@/shared/ui/motion-dialog'
import { Card } from '@/shared/ui/surfaces'
import { ErrorState, LoadingState } from '@/shared/ui/states'

type Group = { id: string; code: string }
type Proposal = { group: Group; assigned: boolean; request: string }

export function CuratorAssignments({
  owner,
  account,
  onClose,
}: {
  owner: string
  account: { id: string; name: string | null }
  onClose: () => void
}) {
  const title = useId()
  const confirmationTitle = useId()
  const cache = useQueryClient()
  const [code, setCode] = useState('')
  const [proposal, setProposal] = useState<Proposal | null>(null)
  const [notice, setNotice] = useState('')
  const assignments = useQuery(curatorAssignmentsQuery(owner, account.id))
  const currentGroups = assignments.data
  const groups = useQuery(scheduleQueries.groups(owner))
  const selected = groups.data?.find(
    (group) =>
      group.code.toLocaleLowerCase('ru') ===
      code.trim().toLocaleLowerCase('ru'),
  )
  const change = useMutation({
    mutationFn: (next: Proposal) =>
      setCuratorAssignment({
        request: next.request,
        curator: account.id,
        group: next.group.id,
        assigned: next.assigned,
      }),
    onSuccess: async () => {
      await Promise.all([
        cache.invalidateQueries({ queryKey: ['staff-assignments', owner] }),
        cache.invalidateQueries({ queryKey: ['staff-actions', owner] }),
        cache.invalidateQueries({ queryKey: ['admin-dashboard', owner] }),
      ])
      setNotice('Назначение обновлено.')
      setProposal(null)
      setCode('')
    },
  })
  function propose(group: Group, assigned: boolean) {
    setNotice('')
    change.reset()
    setProposal({ group, assigned, request: crypto.randomUUID() })
  }

  return (
    <Card role="region" aria-labelledby={title} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={title} className="text-h3 font-semibold wrap-anywhere">
          Группы · {account.name ?? 'Имя не указано'}
        </h3>
        <Button variant="ghost" onClick={onClose}>
          Закрыть назначения
        </Button>
      </div>
      {(assignments.isPending || groups.isPending) && <LoadingState />}
      {assignments.isError && (
        <ErrorState message="Не удалось загрузить назначения." />
      )}
      {groups.isError && (
        <ErrorState message="Не удалось загрузить список групп." />
      )}
      {currentGroups && (
        <>
          {currentGroups.length > 0 ? (
            <ul>
              {currentGroups.map((group) => (
                <li
                  key={group.id}
                  className="flex flex-wrap items-center justify-between gap-2"
                >
                  <span>{group.code}</span>
                  <Button
                    variant="ghost"
                    aria-label={'Снять назначение ' + group.code}
                    onClick={() => propose(group, false)}
                  >
                    Снять
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p>Закреплённых групп нет.</p>
          )}
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              if (
                selected &&
                !currentGroups.some((group) => group.id === selected.id)
              )
                propose(selected, true)
            }}
          >
            <label className="grid min-w-0 flex-1 basis-40 gap-1">
              Номер группы
              <Input
                value={code}
                onChange={(event) => setCode(event.target.value)}
                maxLength={40}
              />
            </label>
            <Button
              type="submit"
              disabled={
                !selected ||
                currentGroups.some((group) => group.id === selected.id)
              }
            >
              Назначить
            </Button>
          </form>
          {!!code.trim() && !selected && !groups.isPending && (
            <p className="text-sm text-muted-foreground">
              Укажи полный номер группы из каталога.
            </p>
          )}
        </>
      )}
      {notice && <p role="status">{notice}</p>}
      <MotionDialog
        open={proposal !== null}
        onDismiss={() => {
          if (!change.isPending) setProposal(null)
        }}
        aria-labelledby={confirmationTitle}
        className="m-auto w-[30rem] max-w-[calc(100%-2rem)] space-y-3 rounded-xl border border-border bg-surface p-4 text-foreground backdrop:bg-black/50"
      >
        {proposal && (
          <>
            <h3 id={confirmationTitle} className="text-h3 font-semibold">
              {proposal.assigned
                ? 'Подтвердить назначение?'
                : 'Снять назначение?'}
            </h3>
            <p className="wrap-anywhere">
              {account.name ?? 'Выбранный пользователь'} · {proposal.group.code}
            </p>
            {change.isError && (
              <ErrorState message="Не удалось сохранить назначение. Повтори попытку." />
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                variant="ghost"
                disabled={change.isPending}
                onClick={() => setProposal(null)}
              >
                Отмена
              </Button>
              <Button
                loading={change.isPending}
                onClick={() => {
                  if (!change.isPending) change.mutate(proposal)
                }}
              >
                Подтвердить
              </Button>
            </div>
          </>
        )}
      </MotionDialog>
    </Card>
  )
}
