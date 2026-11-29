import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { maxMessageLength, useAssistantChat } from '@/features/assistant-chat'
import { Button, IconButton } from '@/shared/ui/button'
import { Textarea } from '@/shared/ui/fields'
import { Icon } from '@/shared/ui/icon'
import { PolyPersona } from '@/shared/ui/poly-persona'
import { ChatHistory, Modal } from './chat-history'
import type { AssistantMetadata } from '@/shared/lib/assistant-response'
import { StudentCards } from './student-cards'
import { KnowledgeCards } from './knowledge-cards'
import { TaskActionCard } from './task-action-card'
import type { TaskAction, TaskActionDecision } from '@/shared/lib/task-action'
import { AssistantMarkdown } from './markdown'

const suggested = [
  'Какие у меня завтра пары?',
  'Как получить справку об обучении?',
  'Как подготовиться к первой сессии?',
]

function PolyMessage({
  children,
  waiting = false,
}: {
  children: ReactNode
  waiting?: boolean
}) {
  return (
    <div className="flex min-w-0 items-start gap-2 py-2 text-sm sm:gap-3">
      <PolyPersona
        state={waiting ? 'thinking' : 'idle'}
        size={38}
        className="shrink-0"
      />
      <div className="min-w-0 flex-1">
        <span className="sr-only">Ответ ассистента</span>
        {children}
      </div>
    </div>
  )
}

function Answer({
  content,
  metadata,
  status,
  streaming,
  regenerate,
  decideAction,
}: {
  content: string
  metadata?: AssistantMetadata
  status: string
  streaming: boolean
  regenerate?: () => void
  decideAction?: (
    actionId: string,
    decision: TaskActionDecision,
  ) => Promise<TaskAction>
}) {
  const [copied, setCopied] = useState('')
  const action = metadata?.taskAction
  const message =
    status === 'interrupted'
      ? 'Генерация остановлена.'
      : status === 'error'
        ? 'Ответ не завершён.'
        : status === 'pending'
          ? 'Ожидаем ответ…'
          : ''
  return (
    <PolyMessage waiting={streaming}>
      {content && <AssistantMarkdown text={content} />}
      {metadata && (
        <>
          <StudentCards metadata={metadata} />
          <KnowledgeCards metadata={metadata} />
          {action && (
            <TaskActionCard
              key={action.id}
              action={action}
              decide={
                decideAction
                  ? (decision) => decideAction(action.id, decision)
                  : undefined
              }
            />
          )}
        </>
      )}
      {message && (
        <p
          className="text-sm text-muted-foreground"
          role={streaming ? 'status' : undefined}
        >
          {message}
        </p>
      )}
      {!streaming && (
        <div className="mt-1 flex flex-wrap items-center gap-1">
          {content && (
            <IconButton
              aria-label="Копировать ответ"
              title="Копировать ответ"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(content)
                  setCopied('Скопировано')
                } catch {
                  setCopied('Не удалось скопировать')
                }
              }}
            >
              <Icon name={copied === 'Скопировано' ? 'check' : 'copy'} />
            </IconButton>
          )}
          {regenerate && (
            <Button variant="ghost" onClick={regenerate}>
              <Icon name="history" />
              Повторить ответ
            </Button>
          )}
          <span role="status" className="text-xs text-muted-foreground">
            {copied}
          </span>
        </div>
      )}
    </PolyMessage>
  )
}

export function AssistantView() {
  const {
    chatId,
    selected,
    messages,
    draft,
    setDraft,
    waiting,
    stopping,
    notice,
    send,
    cancel,
    switchChat,
    regenerate,
    retry,
    canRetry,
    regenerateId,
    decideAction,
  } = useAssistantChat()
  const [desktopHistory, setDesktopHistory] = useState(true)
  const [mobileHistory, setMobileHistory] = useState(false)
  const scrollArea = useRef<HTMLDivElement>(null)
  const nearBottom = useRef(true)
  const lastChatId = useRef(chatId)
  const empty = !chatId && messages.length === 0
  const loading = Boolean(chatId && selected.isPending && !messages.length)
  const unavailable = Boolean(
    chatId &&
    !messages.length &&
    (selected.isError || (selected.isSuccess && !selected.data)),
  )
  const finalMessage = messages.at(-1)

  useLayoutEffect(() => {
    const area = scrollArea.current
    if (lastChatId.current !== chatId) {
      nearBottom.current = true
      lastChatId.current = chatId
    }
    if (area && empty) area.scrollTop = 0
    else if (area && nearBottom.current) area.scrollTop = area.scrollHeight
  }, [chatId, messages, waiting, empty])

  return (
    <div className="flex min-h-0 min-w-0 flex-1 gap-4">
      <section
        aria-label="Чат"
        className="mx-auto flex min-h-0 min-w-0 w-full max-w-[44rem] flex-1 flex-col gap-2"
      >
        <header className="flex items-center justify-between gap-2">
          <Button
            variant="ghost"
            aria-expanded={mobileHistory}
            className="lg:hidden"
            onClick={() => setMobileHistory(true)}
          >
            <Icon name="history" /> Диалоги
          </Button>
          <Button
            variant="ghost"
            aria-expanded={desktopHistory}
            className="hidden lg:inline-flex"
            onClick={() => setDesktopHistory(!desktopHistory)}
          >
            <Icon name="history" /> Диалоги
          </Button>
          <Button variant="secondary" onClick={() => switchChat()}>
            <Icon name="newChat" /> Новый чат
          </Button>
        </header>
        <div
          ref={scrollArea}
          role="region"
          aria-label="Сообщения"
          tabIndex={0}
          className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain rounded-xl px-1 py-1"
          onScroll={(event) => {
            const { scrollHeight, scrollTop, clientHeight } =
              event.currentTarget
            nearBottom.current = scrollHeight - scrollTop - clientHeight < 64
          }}
        >
          {loading && (
            <p role="status" className="text-sm text-muted-foreground">
              Загружаем диалог…
            </p>
          )}
          {unavailable && (
            <div>
              <p role="alert">
                {selected.isError
                  ? 'Не удалось загрузить диалог.'
                  : 'Диалог не найден.'}
              </p>
              {selected.isError && (
                <Button variant="ghost" onClick={() => void selected.refetch()}>
                  Повторить
                </Button>
              )}
            </div>
          )}
          {empty && (
            <div className="grid justify-items-center gap-3 px-3 py-6 text-center sm:py-10">
              <PolyPersona state="greeting" size={104} />
              <h2 className="text-h2 font-semibold">О чём поговорим?</h2>
              <ul className="flex flex-wrap justify-center gap-2">
                {suggested.map((text) => (
                  <li key={text}>
                    <Button
                      variant="outline"
                      className="text-left"
                      onClick={() => send(text)}
                    >
                      {text}
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <ol aria-label="Переписка" className="grid min-w-0 gap-3">
            {messages.map((message) => (
              <li key={message.id} className="min-w-0">
                {message.role === 'assistant' ? (
                  <Answer
                    key={message.id + ':' + message.status}
                    content={message.content}
                    decideAction={
                      chatId
                        ? (actionId, decision) =>
                            decideAction(message.id, actionId, decision)
                        : undefined
                    }
                    status={message.status}
                    metadata={message.metadata}
                    streaming={
                      waiting &&
                      message.id === finalMessage?.id &&
                      message.status === 'pending'
                    }
                    regenerate={
                      !waiting &&
                      !canRetry &&
                      message.id === finalMessage?.id &&
                      regenerateId
                        ? () => regenerate(regenerateId)
                        : undefined
                    }
                  />
                ) : (
                  <p className="ml-auto w-fit max-w-[90%] rounded-xl bg-assistant-surface px-4 py-3 text-sm wrap-anywhere whitespace-pre-wrap">
                    <span className="sr-only">Ты: </span>
                    {message.content}
                  </p>
                )}
              </li>
            ))}
          </ol>
          {waiting && finalMessage?.status !== 'pending' && (
            <PolyMessage waiting>
              <span role="status">Готовлю ответ…</span>
            </PolyMessage>
          )}
        </div>
        <form
          className="flex shrink-0 flex-col gap-1.5 rounded-xl border border-control-border bg-surface p-2 sm:p-3"
          onSubmit={(event) => {
            event.preventDefault()
            send(draft)
          }}
        >
          {(notice || canRetry) && (
            <div className="flex flex-wrap items-center justify-between gap-x-2 text-sm">
              {notice && <p role="status">{notice}</p>}
              {canRetry && (
                <Button variant="ghost" disabled={waiting} onClick={retry}>
                  Повторить
                </Button>
              )}
            </div>
          )}
          <div className="flex min-w-0 items-end gap-2">
            <label htmlFor="assistant-message" className="sr-only">
              Сообщение Поли
            </label>
            <Textarea
              id="assistant-message"
              rows={2}
              value={draft}
              aria-label="Сообщение Поли"
              onChange={(event) => setDraft(event.target.value)}
              maxLength={maxMessageLength}
              disabled={loading || unavailable}
              placeholder="Напиши Поли…"
              className="max-h-28 resize-none border-0 outline-offset-0 [field-sizing:content]"
              onKeyDown={(event) => {
                if (
                  event.key === 'Enter' &&
                  !event.shiftKey &&
                  !event.nativeEvent.isComposing
                ) {
                  event.preventDefault()
                  event.currentTarget.form?.requestSubmit()
                }
              }}
            />
            {waiting ? (
              <IconButton
                aria-label="Остановить генерацию"
                title="Остановить генерацию"
                variant="outline"
                disabled={stopping}
                onClick={() => void cancel()}
              >
                <Icon name="close" />
              </IconButton>
            ) : (
              <IconButton
                type="submit"
                aria-label="Отправить сообщение"
                title="Отправить сообщение"
                variant="default"
                className="bg-primary text-white"
                disabled={loading || unavailable || !draft.trim()}
              >
                <Icon name="send" className="text-white" />
              </IconButton>
            )}
          </div>
        </form>
      </section>
      {desktopHistory && (
        <aside
          aria-label="История диалогов"
          className="hidden min-h-0 w-60 shrink-0 flex-col gap-3 border-l border-border pl-4 lg:flex"
        >
          <ChatHistory onSelect={() => undefined} />
        </aside>
      )}
      {mobileHistory && (
        <Modal
          label="История диалогов"
          className="m-0 h-dvh max-w-[86vw] w-80 rounded-r-xl p-4"
          onClose={() => setMobileHistory(false)}
        >
          <div className="flex h-full min-h-0 flex-col gap-3">
            <ChatHistory
              onSelect={() => setMobileHistory(false)}
              close={() => setMobileHistory(false)}
            />
          </div>
        </Modal>
      )}
    </div>
  )
}
