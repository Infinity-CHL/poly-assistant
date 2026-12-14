import { useLocation, useSearchParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { readText } from '@/shared/lib/data-validation'
import { internationalGuides } from '@/shared/lib/international-guides'
import { readInternationalCategory } from '@/shared/lib/international-categories'
import { useTranslation } from 'react-i18next'
import { useLanguage } from '@/shared/i18n'
import { queryErrorMessage, readableQueryData } from '@/shared/api/query-errors'
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  SpeechControls,
  useAnswerSpeech,
  type AnswerSpeech,
} from '@/features/answer-speech'
import { useTheme } from '@/shared/theme/theme-context'
import { maxMessageLength, useAssistantChat } from '@/features/assistant-chat'
import { Button, IconButton } from '@/shared/ui/button'
import { Icon } from '@/shared/ui/icon'
import {
  PolyPersona,
  type PersonaGaze,
  type PersonaState,
} from '@/shared/ui/poly-persona'
import { useChatScroll } from '../model/use-chat-scroll'
import { ChatComposer } from './chat-composer'
import { ChatHistory } from './chat-history'
import { ChatHistoryPanel } from './chat-history-panel'
import {
  taskActionCards,
  type AssistantMetadata,
} from '@/shared/lib/assistant-response'
import { StudentCards } from './student-cards'
import { KnowledgeCards } from './knowledge-cards'
import { TaskActionCard } from './task-action-card'
import type {
  TaskAction,
  TaskActionDecision,
  TaskProposalChanges,
} from '@/shared/lib/task-action'

const AssistantMarkdown = lazy(() =>
  import('./markdown').then(({ AssistantMarkdown }) => ({ default: AssistantMarkdown })),
)

const listeningGaze: PersonaGaze = { direction: 'input', position: 0.5 }

const suggestedRu = [
  'Какие у меня завтра пары?',
  'Как получить справку о статусе обучающегося?',
  'Как подготовиться к первой сессии?',
]

const suggestedEn = [
  'What classes do I have tomorrow?',
  'How can I get a student status certificate?',
  'How can I prepare for my first exam session?',
]

function PolyMessage({
  children,
  persona,
  listening,
}: {
  children?: ReactNode
  persona?: PersonaState
  listening?: boolean
}) {
  const { t } = useTranslation()
  return (
    <div className="flex min-w-0 items-start gap-2 py-2 text-sm sm:gap-3">
      {persona ? (
        <PolyPersona
          state={persona}
          size={38}
          motion="calm"
          settle
          gaze={listening ? listeningGaze : undefined}
          className="shrink-0"
        />
      ) : (
        <span
          aria-hidden="true"
          className="hidden w-[38px] shrink-0 sm:block"
        />
      )}
      {children && (
        <div className="min-w-0 flex-1">
          <span className="sr-only">{t('chatAnswer')}</span>
          {children}
        </div>
      )}
    </div>
  )
}

function Answer({
  id,
  speech,
  content,
  metadata,
  status,
  streaming,
  persona,
  listening,
  regenerate,
  decideAction,
}: {
  id: string
  speech: AnswerSpeech
  content: string
  metadata?: AssistantMetadata
  status: string
  streaming: boolean
  persona?: PersonaState
  listening?: boolean
  regenerate?: () => void
  decideAction?: (
    actionId: string,
    decision: TaskActionDecision,
    revised?: TaskProposalChanges,
  ) => Promise<TaskAction>
}) {
  const { t } = useTranslation()
  const [copy, setCopy] = useState<{ forText: string; status: string }>()
  const copied = copy?.forText === content ? copy.status : ''
  const actions = taskActionCards(metadata)
  const message =
    status === 'interrupted'
      ? content
        ? t('chatInterruptedPartial')
        : t('chatInterrupted')
      : status === 'error'
        ? t('chatIncomplete')
        : status === 'pending'
          ? content
            ? ''
            : t('chatPreparing')
          : ''
  return (
    <PolyMessage persona={persona} listening={listening}>
      {content && (
        <Suspense fallback={<div className="whitespace-pre-wrap wrap-anywhere">{content}</div>}>
          <AssistantMarkdown text={content} />
        </Suspense>
      )}
      {metadata && (
        <>
          <StudentCards metadata={metadata} />
          <KnowledgeCards metadata={metadata} />
          {actions.map((action) => (
            <TaskActionCard
              key={action.id}
              action={action}
              decide={
                decideAction
                  ? (decision, revised) =>
                      decideAction(action.id, decision, revised)
                  : undefined
              }
            />
          ))}
        </>
      )}
      {message && <p className="text-sm text-muted-foreground">{message}</p>}
      {!streaming && (
        <div className="mt-1 flex flex-wrap items-center gap-1">
          {content && (
            <IconButton
              aria-label={t('chatCopy')}
              title={t('chatCopy')}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(content)
                  setCopy({ forText: content, status: 'copied' })
                } catch {
                  setCopy({
                    forText: content,
                    status: 'failed',
                  })
                }
              }}
            >
              <Icon name={copied === 'copied' ? 'check' : 'copy'} />
            </IconButton>
          )}
          {content && <SpeechControls speech={speech} id={id} text={content} />}
          {regenerate && (
            <Button variant="ghost" onClick={regenerate}>
              <Icon name="history" />
              {t('chatRegenerate')}
            </Button>
          )}
          <span
            role="status"
            className="motion-notice text-xs text-muted-foreground"
          >
            {copied === 'copied' ? t('chatCopied') : copied === 'failed' ? t('chatCopyFailed') : ''}
          </span>
        </div>
      )}
    </PolyMessage>
  )
}

export function AssistantView() {
  const { t } = useTranslation()
  const { language } = useLanguage()
  const { user } = useAuth()
  const { state } = useLocation()
  const [params] = useSearchParams()
  const topic = readInternationalCategory(params.get('topic'))
  const semesterQuestion = user && state?.studyOwner === user.id ? readText(state.studyQuestion, maxMessageLength) : null
  const topicQuestion = semesterQuestion ?? (topic ? internationalGuides[topic][language].question : undefined)
  const { t: intlT } = useTranslation('international')
  const suggested = language === 'en' ? suggestedEn : suggestedRu
  const guest = useAuth().user?.is_anonymous === true
  const {
    chatId,
    selected,
    messages,
    draft,
    setDraft,
    waiting,
    responsePhase,
    responseStatus,
    queued,
    remaining,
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
  const { preferences } = useTheme()
  const speech = useAnswerSpeech(
    preferences.speechRate,
    chatId ?? '',
    preferences.speechVoice,
  )
  const { speak } = speech
  const observedGeneration = useRef(false)
  const [listening, setListening] = useState(false)
  const [desktopHistory, setDesktopHistory] = useState(true)
  const [mobileHistory, setMobileHistory] = useState<{
    open: boolean
    generation: number
  }>()
  const closeMobileHistory = useCallback(() => {
    setMobileHistory((current) => current && { ...current, open: false })
  }, [])
  const {
    viewport,
    content: transcript,
    onScroll,
    jumpToLatest,
    pause,
    showLatest,
  } = useChatScroll(chatId)
  const empty = !chatId && messages.length === 0
  const loading = Boolean(chatId && selected.isPending && !messages.length)
  const hasTranscript = Boolean(readableQueryData(selected))
  const notFound = Boolean(chatId && selected.isSuccess && !selected.data)
  const unavailable = notFound || (selected.isError && !hasTranscript)
  const finalMessage = messages.at(-1)
  useEffect(() => {
    if (responseStatus === 'pending') {
      observedGeneration.current = true
      return
    }
    const generatedHere = observedGeneration.current
    observedGeneration.current = false
    if (
      generatedHere &&
      preferences.autoSpeak &&
      responseStatus === 'completed' &&
      finalMessage?.role === 'assistant' &&
      finalMessage.status === 'completed'
    )
      speak(finalMessage.id, finalMessage.content)
  }, [
    responseStatus,
    preferences.autoSpeak,
    finalMessage?.id,
    finalMessage?.role,
    finalMessage?.status,
    finalMessage?.content,
    speak,
  ])
  const pendingWithoutMessage =
    responsePhase === 'thinking' && finalMessage?.status !== 'pending'
  const announcement =
    responseStatus === 'pending'
      ? queued
        ? t('chatQueuedStatus')
        : t('chatGeneratingStatus')
      : responseStatus === 'completed'
        ? t('chatReady')
        : responseStatus === 'interrupted' && !notice
          ? t('chatInterrupted')
          : responseStatus === 'error' && !notice
            ? t('chatIncomplete')
            : ''
  const errorWithoutMessage =
    responsePhase === 'error' && finalMessage?.role !== 'assistant'
  const persona =
    responsePhase === 'idle' &&
    taskActionCards(finalMessage?.metadata).some(
      (card) => card.state === 'completed',
    )
      ? 'success'
      : responsePhase

  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <section
        aria-label={t('chatRegion')}
        className="mx-auto flex min-h-0 min-w-0 w-full max-w-[44rem] flex-1 flex-col gap-2"
      >
        <header className="flex flex-wrap items-center justify-between gap-2">
          <Button
            variant="ghost"
            aria-expanded={mobileHistory?.open ?? false}
            aria-haspopup="dialog"
            aria-controls={
              mobileHistory ? 'assistant-history-panel' : undefined
            }
            className="lg:hidden"
            onClick={() =>
              setMobileHistory((current) => ({
                open: true,
                generation: (current?.generation ?? 0) + 1,
              }))
            }
          >
            <Icon name="history" /> {t('chatHistory')}
          </Button>
          <Button
            variant="ghost"
            aria-expanded={desktopHistory}
            aria-controls="assistant-history-sidebar"
            className="hidden lg:inline-flex"
            onClick={() => setDesktopHistory(!desktopHistory)}
          >
            <Icon name="history" /> {t('chatHistory')}
          </Button>
          <Button variant="secondary" onClick={() => switchChat()}>
            <Icon name="newChat" /> {t('chatNew')}
          </Button>
        </header>
        <p role="status" className="sr-only">
          {announcement}
        </p>
        <div className="relative flex min-h-0 flex-1 flex-col">
          <div
            ref={viewport}
            role="region"
            aria-label={t('chatMessages')}
            tabIndex={0}
            className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain rounded-xl px-1 py-1"
            onScroll={onScroll}
            onClickCapture={(event) => {
              const disclosure =
                event.target instanceof Element
                  ? event.target.closest('summary')?.parentElement
                  : undefined
              if (disclosure instanceof HTMLDetailsElement && !disclosure.open)
                pause()
            }}
          >
            <div ref={transcript} className="min-w-0 pb-2">
              {loading && (
                <p role="status" className="text-sm text-muted-foreground">
                  {t('chatLoading')}
                </p>
              )}
              {(notFound || selected.isError) && (
                <div>
                  <p role="alert">
                    {selected.isError
                      ? queryErrorMessage(
                          selected.error,
                          t('chatLoadFailed'),
                          hasTranscript,
                          language,
                        )
                      : t('chatNotFound')}
                  </p>
                  {selected.isError && (
                    <Button
                      variant="ghost"
                      onClick={() => void selected.refetch()}
                    >
                      {t('chatRetry')}
                    </Button>
                  )}
                </div>
              )}
              {empty && (
                <div className="grid justify-items-center gap-3 px-3 py-6 text-center sm:py-10">
                  <PolyPersona
                    star
                    greet
                    motion="calm"
                    size={104}
                    gaze={listening ? listeningGaze : undefined}
                  />
                  <h2 className="text-h2 font-semibold">{t('chatWelcome')}</h2>
                  <ul className="flex flex-wrap justify-center gap-2">
                    {topicQuestion && (
                      <li>
                        <Button variant="secondary" className="text-left"
                          title={intlT('useTopicQuestion')} onClick={() => setDraft(topicQuestion)}>
                          {topicQuestion}
                        </Button>
                      </li>
                    )}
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
              <ol aria-label={t('chatTranscript')} className="grid min-w-0 gap-3">
                {messages.map((message) => (
                  <li key={message.id} className="min-w-0">
                    {message.role === 'assistant' ? (
                      <Answer
                        id={message.id}
                        speech={speech}
                        content={message.content}
                        decideAction={
                          chatId
                            ? (actionId, decision, revised) =>
                                decideAction(
                                  message.id,
                                  actionId,
                                  decision,
                                  revised,
                                )
                            : undefined
                        }
                        listening={listening && message.id === finalMessage?.id}
                        status={message.status}
                        persona={
                          message.id === finalMessage?.id &&
                          !pendingWithoutMessage
                            ? persona
                            : undefined
                        }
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
                        <span className="sr-only">{t('chatYou')}</span>
                        {message.content}
                      </p>
                    )}
                  </li>
                ))}
              </ol>
              {pendingWithoutMessage && (
                <PolyMessage persona="thinking">
                  <span>
                    {queued
                      ? t('chatQueued')
                      : t('chatGenerating')}
                  </span>
                </PolyMessage>
              )}
              {errorWithoutMessage && <PolyMessage persona="error" />}
            </div>
          </div>
          {showLatest && (
            <IconButton
              aria-label={t('chatLatest')}
              title={t('chatLatest')}
              variant="secondary"
              className="motion-reveal absolute right-3 bottom-2 shadow-sm"
              onClick={jumpToLatest}
            >
              <Icon name="down" />
            </IconButton>
          )}
        </div>
        {remaining !== undefined && (
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {t(guest ? (remaining ? 'guestChatQuota' : 'guestChatQuotaExceeded') : 'chatQuota', { remaining })}
          </p>
        )}
        <ChatComposer
          scope={chatId}
          draft={draft}
          setDraft={setDraft}
          waiting={waiting}
          stopping={stopping}
          disabled={loading || unavailable}
          notice={notice}
          canRetry={canRetry}
          onListening={setListening}
          send={send}
          cancel={cancel}
          retry={retry}
        />
      </section>
      <aside
        id="assistant-history-sidebar"
        aria-label={t('chatHistoryTitle')}
        className="chat-history-sidebar"
        data-open={desktopHistory || undefined}
        inert={!desktopHistory}
      >
        <div className="chat-history-sidebar-content flex h-full min-h-0 flex-col gap-3 border-l border-border pl-4">
          <ChatHistory />
        </div>
      </aside>
      {mobileHistory && (
        <ChatHistoryPanel
          open={mobileHistory.open}
          generation={mobileHistory.generation}
          onDismiss={closeMobileHistory}
        />
      )}
    </div>
  )
}
