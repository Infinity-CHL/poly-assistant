import { useTranslation } from 'react-i18next'
import { useEffect, useId, useRef, useState } from 'react'
import { useAssistantChat } from '@/features/assistant-chat'
import { queryErrorMessage, readableQueryData } from '@/shared/api/query-errors'
import { useLanguage } from '@/shared/i18n'
import { cn } from '@/shared/lib/utils'
import { Button, IconButton } from '@/shared/ui/button'
import { Input, SearchInput } from '@/shared/ui/fields'
import { Icon } from '@/shared/ui/icon'
import { MotionDialog } from '@/shared/ui/motion-dialog'
import { useMinuteClock } from '@/shared/lib/use-minute-clock'
import { groupChatHistory } from '../model/chat-presentation'
import { Skeleton, SkeletonStatus } from '@/shared/ui/skeleton'

type HistoryAction = { id: string; title: string; kind: 'rename' | 'delete' }

function HistorySkeleton() {
  const { t: releaseT } = useTranslation('releaseUi')
  return (
    <SkeletonStatus
      label={releaseT("loadingChats")}
      className="min-h-0 space-y-2 overflow-hidden px-1"
    >
      <Skeleton className="my-2 h-3 w-18" />
      {[0, 1, 2, 3].map((index) => (
        <div
          key={index}
          className="grid min-h-14 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-lg border border-border px-2"
        >
          <Skeleton className={index % 2 ? 'w-3/4' : 'w-full'} />
          <div className="flex gap-4 px-3">
            <Skeleton className="size-5 rounded-full" />
            <Skeleton className="size-5 rounded-full" />
          </div>
        </div>
      ))}
    </SkeletonStatus>
  )
}

export function ChatHistory({
  onSelect,
  close,
}: {
  onSelect?: () => void
  close?: () => void
}) {
  const { t: releaseT } = useTranslation('releaseUi')
  const { t } = useTranslation()
  const { language } = useLanguage()
  const { history, chatId, switchChat, rename, remove, waiting } =
    useAssistantChat()
  const id = useId()
  const renameField = useRef<HTMLInputElement>(null)
  const [search, setSearch] = useState('')
  const [action, setAction] = useState<HistoryAction | null>(null)
  const [actionOpen, setActionOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const data = readableQueryData(history)
  const filter = search.trim().toLocaleLowerCase('ru-RU')
  const list = (data ?? []).filter((chat) =>
    chat.title.toLocaleLowerCase('ru-RU').includes(filter),
  )
  const groups = groupChatHistory(list, new Date(useMinuteClock()))
  const validTitle = Boolean(title.trim() && title.trim() !== action?.title)
  const renameOpen = actionOpen && action?.kind === 'rename'

  useEffect(() => {
    if (renameOpen) renameField.current?.select()
  }, [renameOpen])

  function openAction(
    chat: Omit<HistoryAction, 'kind'>,
    kind: HistoryAction['kind'],
  ) {
    setTitle(chat.title)
    setError('')
    setAction({ id: chat.id, title: chat.title, kind })
    setActionOpen(true)
  }

  async function confirm() {
    if (
      !action ||
      !actionOpen ||
      busy ||
      (action.kind === 'rename' && !validTitle)
    )
      return
    setBusy(true)
    setError('')
    try {
      if (action.kind === 'rename') await rename(action.id, title.trim())
      else await remove(action.id)
      setActionOpen(false)
    } catch {
      setError(releaseT('editChatError'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="flex min-w-0 shrink-0 items-center justify-between gap-2">
        <h2 className="text-h3 font-semibold">{releaseT("chats")}</h2>
        {close && (
          <IconButton aria-label={releaseT("closeHistory")} onClick={close}>
            <Icon name="close" />
          </IconButton>
        )}
      </div>
      <div className="shrink-0">
        <SearchInput
          aria-label={releaseT("searchTitles")}
          placeholder={releaseT("findChat")}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      {!data && history.isPending && <HistorySkeleton />}
      <div
        className="min-h-0 flex-1 space-y-4 overflow-x-hidden overflow-y-auto overscroll-contain px-1 pb-1"
        role="region"
        aria-label={releaseT("chatList")}
        tabIndex={0}
      >
        {history.isError && (
          <div className="text-sm">
            <p role="alert">
              {queryErrorMessage(
                history.error,
                releaseT("loadHistoryError"),
                Boolean(data?.length),
                language,
              )}
            </p>
            <Button variant="ghost" onClick={() => void history.refetch()}>{releaseT("retry")}</Button>
          </div>
        )}
        {!history.isError && data && !list.length && (
          <div className="rounded-lg border border-dashed border-border px-3 py-5 text-center text-sm">
            <Icon
              name={filter ? 'search' : 'history'}
              className="mb-2 size-6 text-muted-foreground"
            />
            <p className="font-semibold">
              {filter ? releaseT("noResults") : releaseT("noChats")}
            </p>
            <p className="mt-1 text-muted-foreground">
              {filter
                ? releaseT("changeQuery")
                : releaseT("startChat")}
            </p>
            {filter && (
              <Button
                variant="ghost"
                className="mt-2"
                onClick={() => setSearch('')}
              >{releaseT("clearSearch")}</Button>
            )}
          </div>
        )}
        {groups.map(({ label, items }) => (
          <section key={label} aria-label={label}>
            <h3 className="mb-2 px-1 text-xs font-semibold text-muted-foreground">
              {label}
            </h3>
            <ul className="space-y-2">
              {items.map((chat) => {
                const active = chat.id === chatId
                const titleId = id + '-' + chat.id
                return (
                  <li
                    key={chat.id}
                    className={cn(
                      'grid min-h-14 min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center rounded-lg border px-1',
                      active
                        ? 'border-control-border bg-accent text-accent-foreground'
                        : 'border-border bg-surface',
                    )}
                  >
                    <Button
                      appearance="content"
                      className="min-h-11 min-w-0 rounded-md px-1.5 py-1.5 text-left text-sm leading-snug font-semibold hover:underline"
                      aria-current={active ? 'page' : undefined}
                      title={chat.title}
                      onClick={() => {
                        if (!active) switchChat(chat.id)
                        onSelect?.()
                      }}
                    >
                      <span id={titleId} className="line-clamp-3 wrap-anywhere">
                        {chat.title}
                      </span>
                    </Button>
                    <div className="flex">
                      <IconButton
                        aria-label={releaseT("renameChat")}
                        aria-describedby={titleId}
                        title={releaseT("renameChat")}
                        className="text-muted-foreground"
                        disabled={waiting}
                        onClick={() => openAction(chat, 'rename')}
                      >
                        <Icon name="pen" />
                      </IconButton>
                      <IconButton
                        aria-label={releaseT("deleteChat")}
                        aria-describedby={titleId}
                        title={releaseT("deleteChat")}
                        className="text-muted-foreground"
                        disabled={waiting}
                        onClick={() => openAction(chat, 'delete')}
                      >
                        <Icon name="trash" />
                      </IconButton>
                    </div>
                  </li>
                )
              })}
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
          aria-labelledby={id + '-action-heading'}
          className="chat-history-action m-auto w-[min(24rem,calc(100%-2rem))] overflow-y-auto rounded-xl border border-border bg-surface p-4 text-foreground backdrop:bg-black/45"
        >
          <form
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault()
              void confirm()
            }}
          >
            <h2 id={id + '-action-heading'} className="text-h3 font-semibold">
              {action.kind === 'rename'
                ? releaseT("renameChat")
                : releaseT("deleteChatTitle")}
            </h2>
            {action.kind === 'rename' ? (
              <label className="grid gap-1 text-sm">{releaseT("chatName")}<Input
                  ref={renameField}
                  maxLength={240}
                  readOnly={busy}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                />
              </label>
            ) : (
              <p className="text-sm wrap-anywhere">
                {t('chatDeleteNotice', { title: action.title })}
              </p>
            )}
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() => setActionOpen(false)}
              >{releaseT("cancel")}</Button>
              <Button
                type="submit"
                variant={action.kind === 'delete' ? 'destructive' : 'default'}
                loading={busy}
                disabled={action.kind === 'rename' && !validTitle}
              >
                {action.kind === 'delete' ? releaseT("deleteChat") : releaseT("save")}
              </Button>
            </div>
          </form>
        </MotionDialog>
      )}
    </>
  )
}
