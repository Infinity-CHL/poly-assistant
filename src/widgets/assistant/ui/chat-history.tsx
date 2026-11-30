import { useState } from 'react'
import { useAssistantChat } from '@/features/assistant-chat'
import { queryErrorMessage, readableQueryData } from '@/shared/api/query-errors'
import { Button, IconButton } from '@/shared/ui/button'
import { Input, SearchInput } from '@/shared/ui/fields'
import { Icon } from '@/shared/ui/icon'
import { MotionDialog } from '@/shared/ui/motion-dialog'
import { useMinuteClock } from '@/shared/lib/use-minute-clock'
import { groupChatHistory } from '../model/chat-presentation'
import { Skeleton, SkeletonStatus } from '@/shared/ui/skeleton'

type HistoryAction = { id: string; title: string; kind: 'rename' | 'delete' }

export function ChatHistory({
  onSelect,
  close,
}: {
  onSelect: () => void
  close?: () => void
}) {
  const { history, chatId, switchChat, rename, remove, waiting } =
    useAssistantChat()
  const [search, setSearch] = useState('')
  const [action, setAction] = useState<HistoryAction | null>(null)
  const [actionOpen, setActionOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const data = readableQueryData(history)
  const list = (data ?? []).filter((chat) =>
    chat.title
      .toLocaleLowerCase('ru-RU')
      .includes(search.trim().toLocaleLowerCase('ru-RU')),
  )

  const groups = groupChatHistory(list, new Date(useMinuteClock()))

  async function confirm() {
    if (!action || !actionOpen || busy) return
    setBusy(true)
    setError('')
    try {
      if (action.kind === 'rename') await rename(action.id, title.trim())
      else await remove(action.id)
      setActionOpen(false)
    } catch (error) {
      setError(
        error instanceof Error ? error.message : 'Не удалось изменить диалог.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="flex min-w-0 items-center justify-between gap-2">
        <h2 className="text-h3 font-semibold">Диалоги</h2>
        {close && (
          <IconButton aria-label="Закрыть историю" onClick={close}>
            <Icon name="close" />
          </IconButton>
        )}
      </div>
      <SearchInput
        aria-label="Поиск по названиям"
        placeholder="Найти диалог"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      {history.isPending && (
        <SkeletonStatus
          label="Загружаем диалоги…"
          className="min-h-0 overflow-hidden"
        >
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="px-3">
              <div className="flex h-11 items-center">
                <Skeleton className="w-4/5" />
              </div>
              <div className="flex h-9 items-center gap-3">
                <Skeleton className="h-3 w-20" />
                <Skeleton className="h-3 w-12" />
              </div>
            </div>
          ))}
        </SkeletonStatus>
      )}
      {history.isError && (
        <div className="text-sm">
          <p role="alert">{queryErrorMessage(history.error, 'Не удалось загрузить историю.', Boolean(data?.length))}</p>
          <Button variant="ghost" onClick={() => void history.refetch()}>
            Повторить
          </Button>
        </div>
      )}
      {!history.isError && data && !list.length && (
        <div className="rounded-lg border border-border p-3 text-sm">
          <p className="font-semibold">
            {search.trim() ? 'Диалоги не найдены' : 'Здесь пока нет диалогов'}
          </p>
          <p className="mt-1 text-muted-foreground">
            {search.trim()
              ? 'Проверь название или очисти поиск.'
              : 'Начни новый чат, чтобы сохранить переписку.'}
          </p>
          {search.trim() && (
            <Button
              variant="ghost"
              className="mt-1"
              onClick={() => setSearch('')}
            >
              Очистить поиск
            </Button>
          )}
        </div>
      )}
      <div className="min-h-0 space-y-3 overflow-y-auto overscroll-contain">
        {groups.map(({ label, items }) => (
          <section key={label} aria-label={label}>
            <h3 className="px-3 pb-1 text-xs font-semibold text-muted-foreground">
              {label}
            </h3>
            <ul>
              {items.map((chat) => (
                <li
                  key={chat.id}
                  className={
                    chat.id === chatId
                      ? 'motion-reveal rounded-lg bg-accent'
                      : 'motion-reveal rounded-lg hover:bg-muted'
                  }
                >
                  <button
                    type="button"
                    className="block min-h-11 w-full truncate rounded-md px-3 text-left text-sm font-semibold"
                    title={chat.title}
                    aria-current={chat.id === chatId ? 'page' : undefined}
                    onClick={() => {
                      if (chat.id !== chatId) switchChat(chat.id)
                      onSelect()
                    }}
                  >
                    {chat.title}
                  </button>
                  <div className="flex flex-wrap px-1">
                    <Button
                      variant="ghost"
                      className="min-h-9 px-2 text-xs"
                      disabled={waiting}
                      onClick={() => {
                        setTitle(chat.title)
                        setError('')
                        setAction({ ...chat, kind: 'rename' })
                        setActionOpen(true)
                      }}
                    >
                      Переименовать
                    </Button>
                    <Button
                      variant="ghost"
                      className="min-h-9 px-2 text-xs"
                      disabled={waiting}
                      onClick={() => {
                        setError('')
                        setAction({ ...chat, kind: 'delete' })
                        setActionOpen(true)
                      }}
                    >
                      Удалить
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {action && (
        <MotionDialog
          open={actionOpen}
          onDismiss={() => {
            if (!busy) setActionOpen(false)
          }}
          aria-label={
            action.kind === 'rename' ? 'Переименовать диалог' : 'Удалить диалог'
          }
          className="m-auto max-h-dvh w-[min(24rem,calc(100%-2rem))] rounded-xl border border-border bg-surface p-4 text-foreground backdrop:bg-black/45"
        >
          <form
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault()
              void confirm()
            }}
          >
            <h2 className="text-h3 font-semibold">
              {action.kind === 'rename' ? 'Новое название' : 'Удалить диалог?'}
            </h2>
            {action.kind === 'rename' ? (
              <Input
                aria-label="Название диалога"
                maxLength={240}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            ) : (
              <p className="text-sm wrap-anywhere">
                «{action.title}» и все его сообщения будут удалены.
              </p>
            )}
            {error && (
              <p role="alert" className="text-sm">
                {error}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() => setActionOpen(false)}
              >
                Отмена
              </Button>
              <Button
                type="submit"
                variant={action.kind === 'delete' ? 'destructive' : 'default'}
                loading={busy}
                disabled={action.kind === 'rename' && !title.trim()}
              >
                {action.kind === 'delete' ? 'Удалить диалог' : 'Сохранить'}
              </Button>
            </div>
          </form>
        </MotionDialog>
      )}
    </>
  )
}
