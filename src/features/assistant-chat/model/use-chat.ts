import { useLanguage } from '@/shared/i18n'
import { readText, readUuid } from '@/shared/lib/data-validation'
import { readHomeQuestion, saveHomeQuestion } from '@/shared/lib/home-question'
import { useBlockAppUpdate } from '@/shared/lib/update-safety'
import { useLayoutEffect, useRef, useState } from 'react'
import { isAccessError, readableQueryData } from '@/shared/api/query-errors'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { matchPath, useLocation, useNavigate } from 'react-router'
import {
  taskActionCards,
  type AssistantMetadata,
} from '@/shared/lib/assistant-response'
import { refreshTasks } from '@/entities/task'
import { inboxKey } from '@/entities/notification'
import type {
  TaskActionDecision,
  TaskProposalChanges,
} from '@/shared/lib/task-action'
import { routes } from '@/shared/config/routes'
import {
  AssistantRequestError,
  assistantErrorMessage,
  decideTaskAction,
  loadAssistantQuota,
  maxMessageLength,
  stopAnswer,
  streamAnswer,
  type TurnRequest,
} from '../api/client'
import { deleteChat, listChats, loadChat, renameChat } from '../api/history'

type TranscriptMessage = NonNullable<
  Awaited<ReturnType<typeof loadChat>>
>[number]

interface LiveTurn {
  turn: TurnRequest
  queued?: boolean
  answerId?: string
  metadata?: AssistantMetadata
  text: string
  status: 'pending' | 'completed' | 'interrupted' | 'error'
}

export function useChat(ownerId: string, accessToken: string | undefined) {
  const { language } = useLanguage()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const rawChatId = matchPath(routes.chat, pathname)?.params.chatId
  const chatId = readUuid(rawChatId)?.toLowerCase() ?? null
  const invalidChatRoute = rawChatId !== undefined && chatId === null
  const indexRoute = Boolean(matchPath(routes.assistant, pathname))
  const authenticated = Boolean(accessToken)
  const chatPath = indexRoute || Boolean(chatId)
  const indexRef = useRef(indexRoute)
  const channel = useRef<BroadcastChannel>(null)
  const [drafts, setDrafts] = useState(() => new Map<string | null, string>())
  const [homeQuestion, setHomeQuestion] = useState(() => readHomeQuestion(ownerId))
  const homeDraft = !chatId || chatId === homeQuestion?.chatId ? homeQuestion : undefined
  const [live, setLive] = useState<LiveTurn | null>(null)
  const [waiting, setWaiting] = useState(false)
  const [stopping, setStopping] = useState(false)
  const draft = drafts.get(chatId) ?? (!waiting ? homeDraft?.text : undefined) ?? ''
  useBlockAppUpdate(
    waiting || stopping || Boolean(homeQuestion) || [...drafts.values()].some((value) => value.trim()),
  )
  const [notice, setNotice] = useState<AssistantRequestError['code'] | 'cancelled' | 'stopped' | null>(null)
  const [retry, setRetry] = useState<TurnRequest | null>(null)
  const active = useRef<{
    controller: AbortController
    turn: TurnRequest
  } | null>(null)
  const cache = useQueryClient()
  const historyKey = ['assistant-history', ownerId]
  const chatKey = ['assistant-chat', ownerId, chatId]

  const quotaKey = ['assistant-quota', ownerId]
  const quota = useQuery({
    queryKey: quotaKey,
    queryFn: ({ signal }) => loadAssistantQuota(accessToken, signal),
    enabled: Boolean(ownerId && chatPath && accessToken),
    retry: false,
  })
  const history = useQuery({
    queryKey: historyKey,
    queryFn: ({ signal }) => listChats(ownerId, signal),
    enabled: Boolean(ownerId && accessToken && chatPath),
  })
  const selected = useQuery({
    queryKey: chatKey,
    queryFn: ({ signal }) => loadChat(ownerId, chatId ?? '', signal),
    enabled: Boolean(ownerId && accessToken && chatId),
  })

  useLayoutEffect(() => {
    indexRef.current = indexRoute
  }, [indexRoute])

  useLayoutEffect(() => {
    if (!ownerId || !authenticated || typeof BroadcastChannel === 'undefined') return
    const updates = new BroadcastChannel('poly:assistant:' + ownerId)
    channel.current = updates
    updates.onmessage = ({ data }) => {
      const id = readUuid(data)
      if (!id) return
      void cache.invalidateQueries({ queryKey: ['assistant-history', ownerId] })
      void cache.invalidateQueries({ queryKey: ['assistant-chat', ownerId, id] })
    }
    return () => {
      updates.close()
      channel.current = null
    }
  }, [cache, ownerId, authenticated])

  useLayoutEffect(
    () => () => {
      active.current?.controller.abort()
      active.current = null
    },
    [],
  )

  function invalidate(id: string) {
    return Promise.all([
      cache.invalidateQueries({ queryKey: historyKey }),
      cache.invalidateQueries({ queryKey: ['assistant-chat', ownerId, id] }),
    ])
  }

  async function submit(turn: TurnRequest) {
    if (active.current) return
    turn = { ...turn, language }
    const controller = new AbortController()
    const request = { controller, turn }
    active.current = request
    setWaiting(true)
    setNotice(null)
    setRetry(null)
    const current: LiveTurn = { turn, text: '', status: 'pending' }
    setLive({ ...current })
    let nextFrame = 0
    function publish() {
      cancelAnimationFrame(nextFrame)
      nextFrame = 0
      if (active.current === request) setLive({ ...current })
    }
    try {
      for await (const event of streamAnswer(
        turn,
        accessToken,
        controller.signal,
      )) {
        if (active.current !== request) return
        if (event.type === 'queued') {
          current.queued = true
        } else if (event.type === 'start') {
          current.queued = false
          void cache.invalidateQueries({ queryKey: quotaKey })
          current.answerId = event.answerId
          if (turn.newChat && indexRef.current) {
            void navigate(routes.assistant + '/' + event.chatId, {
              replace: true,
            })
          }
          void cache.invalidateQueries({ queryKey: historyKey })
        } else if (event.type === 'delta') {
          current.text += event.text
          if (!nextFrame) nextFrame = requestAnimationFrame(publish)
          continue
        } else {
          current.queued = false
          current.status = event.status
          if (!current.answerId && event.status === 'interrupted')
            setNotice('cancelled')
          current.metadata = event.metadata
          if (current.status === 'completed') {
            if (readHomeQuestion(ownerId)?.attemptId === turn.attemptId) {
              saveHomeQuestion(ownerId)
            }
            setHomeQuestion((previous) => previous?.attemptId === turn.attemptId ? undefined : previous)
          }
        }
        publish()
      }
    } catch (error) {
      if (active.current !== request) return
      const failure =
        error instanceof AssistantRequestError
          ? error
          : new AssistantRequestError('backend_unavailable')
      current.queued = false
      current.status = controller.signal.aborted ? 'interrupted' : 'error'
      publish()
      setNotice(
        controller.signal.aborted ? 'stopped' : failure.code,
      )
      if (
        !controller.signal.aborted &&
        ((!current.answerId &&
          ![
            'unauthorized',
            'forbidden',
            'quota_exceeded',
            'guest_quota_exceeded',
            'guest_session_unavailable',
            'server_quota_exceeded',
            'model_quota_exceeded',
          ].includes(failure.code)) ||
          failure.code === 'backend_unavailable' ||
          failure.code === 'storage_unavailable')
      )
        setRetry(turn)
    } finally {
      cancelAnimationFrame(nextFrame)
      if (active.current === request) {
        try {
          channel.current?.postMessage(turn.chatId)
          await Promise.all([
            invalidate(turn.chatId),
            cache.invalidateQueries({ queryKey: quotaKey }),
          ])
        } finally {
          if (active.current === request) {
            active.current = null
            setWaiting(false)
            setStopping(false)
          }
        }
      }
    }
  }

  function updateDraft(id: string | null, value: string) {
    setDrafts((previous) => {
      if ((previous.get(id) ?? '') === value) return previous
      const next = new Map(previous)
      if (value) next.set(id, value)
      else next.delete(id)
      return next
    })
  }

  function sendFromHome(input: string) {
    const text = readText(input, maxMessageLength)
    if (active.current || !ownerId || !accessToken) return
    void navigate(routes.assistant)
    if (!text) return
    const turn = homeDraft?.text === text ? homeDraft : {
      chatId: crypto.randomUUID(),
      newChat: true,
      userMessageId: crypto.randomUUID(),
      attemptId: crypto.randomUUID(),
      text,
    }
    saveHomeQuestion(ownerId, turn)
    setHomeQuestion(turn)
    updateDraft(null, '')
    indexRef.current = true
    void submit(turn)
  }

  function send(input: string) {
    const text = readText(input, maxMessageLength)
    if (!text || invalidChatRoute || active.current) return
    if (input === draft) updateDraft(chatId, '')
    if (homeDraft?.text === text) {
      void submit(homeDraft)
      return
    }
    void submit({
      chatId: chatId ?? crypto.randomUUID(),
      newChat: !chatId,
      userMessageId: crypto.randomUUID(),
      attemptId: crypto.randomUUID(),
      text,
    })
  }

  function regenerate(userMessageId: string) {
    if (!chatId || !readUuid(userMessageId)) return
    void submit({
      chatId,
      newChat: false,
      userMessageId,
      attemptId: crypto.randomUUID(),
    })
  }

  async function cancel() {
    const request = active.current
    if (!request || stopping) return
    setStopping(true)
    if (!live?.answerId) request.controller.abort()
    try {
      await stopAnswer(request.turn.attemptId, accessToken)
    } catch {
      request.controller.abort()
    }
  }

  function switchChat(id?: string) {
    const previous = active.current
    if (previous && waiting) {
      void stopAnswer(previous.turn.attemptId, accessToken).catch(
        () => undefined,
      )
      previous.controller.abort()
    }
    active.current = null
    setWaiting(false)
    setStopping(false)
    setLive(null)
    setRetry(null)
    setNotice(null)
    void navigate(id ? routes.assistant + '/' + id : routes.assistant)
    if (previous) void invalidate(previous.turn.chatId)
  }

  const overlay =
    !isAccessError(selected.error) &&
    (selected.data !== null || waiting) &&
    live &&
    (live.turn.chatId === chatId || (!chatId && live.turn.newChat))
      ? live
      : null
  const messages: TranscriptMessage[] = [...(readableQueryData(selected) ?? [])]
  if (
    overlay?.turn.text &&
    !messages.some((message) => message.id === overlay.turn.userMessageId)
  ) {
    messages.push({
      id: overlay.turn.userMessageId,
      role: 'user',
      content: overlay.turn.text,
      status: 'completed',
      reply_to: null,
      metadata: undefined,
      created_at: '',
    })
  }
  if (overlay?.answerId) {
    const saved = messages.find((message) => message.id === overlay.answerId)
    if (
      !saved ||
      overlay.status === 'pending' ||
      waiting ||
      saved.status === 'pending' ||
      (overlay.metadata && !saved.metadata)
    ) {
      const updated = {
        id: overlay.answerId,
        role: 'assistant' as const,
        content: overlay.text,
        status: overlay.status,
        reply_to: overlay.turn.userMessageId,
        metadata: overlay.metadata ?? saved?.metadata,
        created_at: '',
      }
      const index = messages.findIndex(
        (message) => message.id === overlay.answerId,
      )
      if (index >= 0) messages[index] = updated
      else messages.push(updated)
    }
  }

  const last = messages.at(-1)
  const responsePhase: 'idle' | 'thinking' | 'speaking' | 'error' =
    overlay?.status === 'pending'
      ? overlay.text.length
        ? 'speaking'
        : 'thinking'
      : overlay?.status === 'error'
        ? 'error'
        : 'idle'
  return {
    chatId,
    history,
    selected,
    messages,
    waiting,
    responsePhase,
    responseStatus: overlay?.status,
    queued: Boolean(overlay?.queued),
    remaining: readableQueryData(quota),
    stopping,
    notice: !overlay || !notice ? null : notice === 'cancelled'
      ? (language === 'en' ? 'Request cancelled.' : 'Запрос отменён.')
      : notice === 'stopped'
        ? (language === 'en' ? 'Generation stopped.' : 'Генерация остановлена.')
        : assistantErrorMessage(notice, language),
    draft,
    setDraft: (value: string) => {
      if (homeDraft && !waiting && value !== homeDraft.text) {
        saveHomeQuestion(ownerId)
        setHomeQuestion(undefined)
      }
      updateDraft(chatId, value)
    },
    send,
    sendFromHome,
    cancel,
    switchChat,
    regenerate,
    canRetry: Boolean(
      retry && (retry.chatId === chatId || (!chatId && retry.newChat)),
    ),
    retry: () => {
      if (retry) void submit(retry)
    },
    regenerateId:
      last?.role === 'assistant' && !taskActionCards(last.metadata).length
        ? last.reply_to
        : null,
    decideAction: async (
      answerId: string,
      actionId: string,
      decision: TaskActionDecision,
      revised?: TaskProposalChanges,
    ) => {
      if (!chatId) throw new AssistantRequestError('chat_not_found')
      try {
        const { metadata, action } = await decideTaskAction(
          { chatId, answerId, actionId, decision, ...(revised && { revised }) },
          accessToken,
        )
        cache.setQueryData<TranscriptMessage[]>(chatKey, (previous) =>
          previous?.map((message) =>
            message.id === answerId
              ? {
                  ...message,
                  metadata:
                    metadata.taskActions && message.metadata?.taskActions
                      ? {
                          ...metadata,
                          taskActions: message.metadata.taskActions.map(
                            (card) => (card.id === actionId ? action : card),
                          ),
                        }
                      : metadata,
                }
              : message,
          ),
        )
        channel.current?.postMessage(chatId)
        return action
      } finally {
        void cache.invalidateQueries({ queryKey: chatKey })
        void refreshTasks(cache, ownerId)
        void cache.invalidateQueries({ queryKey: inboxKey(ownerId) })
      }
    },
    rename: async (id: string, title: string) => {
      await renameChat(ownerId, id, title)
      channel.current?.postMessage(id)
      await invalidate(id)
    },
    remove: async (id: string) => {
      await deleteChat(ownerId, id)
      channel.current?.postMessage(id)
      if (homeQuestion?.chatId === id) {
        saveHomeQuestion(ownerId)
        setHomeQuestion(undefined)
      }
      updateDraft(id, '')
      if (id === chatId) switchChat()
      cache.removeQueries({
        queryKey: ['assistant-chat', ownerId, id],
        exact: true,
      })
      await invalidate(id)
    },
  }
}
