import { Link } from 'react-router'
import type { ReactNode } from 'react'
import { brand } from '@/shared/config/brand'
import { routes } from '@/shared/config/routes'
import { Textarea } from '@/shared/ui/fields'
import { Icon } from '@/shared/ui/icon'
import { PolyPersona, type PersonaState } from '@/shared/ui/poly-persona'

const suggested = [
  { text: 'Какие у меня завтра пары?', to: routes.schedule },
  { text: 'Как получить справку об обучении?', to: routes.documents },
  { text: 'Где находится мой корпус?', to: routes.navigation },
]

function SuggestedPrompts() {
  return (
    <ul className="flex flex-wrap justify-center gap-2">
      {suggested.map(({ to, text }) => (
        <li key={to}>
          <Link
            to={to}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-surface px-3 py-2 text-left text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground"
          >
            {text}
            <Icon name="arrow" className="size-4 text-accent-foreground" />
          </Link>
        </li>
      ))}
    </ul>
  )
}

function ChatMessage({
  children,
  state = 'idle',
}: {
  children: ReactNode
  state?: PersonaState
}) {
  return (
    <div className="flex items-start gap-2 rounded-xl bg-assistant-surface p-3 text-sm sm:p-4">
      <PolyPersona state={state} size={42} className="shrink-0" />
      <div className="min-w-0 wrap-anywhere">
        <p className="mb-1 font-semibold">{brand.assistantName}</p>
        {children}
      </div>
    </div>
  )
}

function ChatComposer() {
  return (
    <div className="rounded-xl border border-border bg-surface p-3 sm:p-4">
      <label htmlFor="message" className="mb-2 block text-sm font-medium">
        Сообщение
      </label>
      <Textarea
        id="message"
        rows={2}
        disabled
        placeholder="Отправка сообщений пока недоступна"
        className="resize-none"
      />
    </div>
  )
}

export function AssistantView({
  conversation = false,
}: {
  conversation?: boolean
}) {
  return (
    <section className="mx-auto grid max-w-[44rem] gap-6">
      <header className="grid justify-items-center gap-3 rounded-xl bg-assistant-surface px-4 py-7 text-center sm:p-10">
        <PolyPersona state="greeting" size={118} />
        <h1 className="text-display font-semibold tracking-tight">
          {conversation
            ? 'Диалог с ' + brand.assistantName
            : 'О чём поговорим?'}
        </h1>
        <p className="max-w-sm text-sm text-assistant-muted sm:text-base">
          Учёба, документы и навигация по Политеху.
        </p>
      </header>
      <ChatMessage state="offline">
        <p>
          {conversation
            ? 'История диалога пока недоступна.'
            : 'Чат пока недоступен. Ниже — переходы к расписанию, документам и корпусам.'}
        </p>
      </ChatMessage>
      <SuggestedPrompts />
      <ChatComposer />
    </section>
  )
}
