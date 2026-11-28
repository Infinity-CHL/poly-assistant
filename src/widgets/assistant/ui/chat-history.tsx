import { useLayoutEffect, useRef, useState } from 'react'
import { useAssistantChat } from '@/features/assistant-chat'
import { Button, IconButton } from '@/shared/ui/button'
import { Input, SearchInput } from '@/shared/ui/fields'
import { Icon } from '@/shared/ui/icon'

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
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const list = (history.data ?? []).filter((chat) =>
    chat.title
      .toLocaleLowerCase('ru-RU')
      .includes(search.trim().toLocaleLowerCase('ru-RU')),
  )

  async function confirm() {
    if (!action || busy) return
    setBusy(true)
    setError('')
    try {
      if (action.kind === 'rename') await rename(action.id, title.trim())
      else await remove(action.id)
      setAction(null)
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
        <p role="status" className="text-sm text-muted-foreground">
          Загружаем диалоги…
        </p>
      )}
      {history.isError && (
        <div className="text-sm">
          <p role="alert">Не удалось загрузить историю.</p>
          <Button variant="ghost" onClick={() => void history.refetch()}>
            Повторить
          </Button>
        </div>
      )}
      {history.isSuccess && !list.length && (
        <p className="text-sm text-muted-foreground">
          {search.trim()
            ? 'Диалоги не найдены.'
            : 'Здесь появятся твои диалоги.'}
        </p>
      )}
      <ul className="min-h-0 overflow-y-auto overscroll-contain">
        {list.map((chat) => (
          <li
            key={chat.id}
            className={
              chat.id === chatId
                ? 'rounded-lg bg-accent'
                : 'rounded-lg hover:bg-muted'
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
                }}
              >
                Удалить
              </Button>
            </div>
          </li>
        ))}
      </ul>
      {action && (
        <Modal
          onClose={() => {
            if (!busy) setAction(null)
          }}
          label={
            action.kind === 'rename' ? 'Переименовать диалог' : 'Удалить диалог'
          }
          className="m-auto w-[min(24rem,calc(100%-2rem))] rounded-xl p-4"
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
                onClick={() => setAction(null)}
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
        </Modal>
      )}
    </>
  )
}

export function Modal({
  children,
  onClose,
  label,
  className,
}: {
  children: React.ReactNode
  onClose: () => void
  label: string
  className: string
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    dialog.current?.showModal()
  }, [])
  return (
    <dialog
      ref={dialog}
      aria-label={label}
      className={
        'max-h-dvh border border-border bg-surface text-foreground backdrop:bg-black/45 ' +
        className
      }
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      {children}
    </dialog>
  )
}
