import { Link } from 'react-router'
import type { AssistantMetadata } from '@/shared/lib/assistant-response'
import { Icon } from '@/shared/ui/icon'

export function ScheduleCards({ metadata }: { metadata: AssistantMetadata }) {
  const blocks = metadata.blocks.filter(
    ({ type }) =>
      type === 'schedule' || type === 'lesson' || type === 'free_time',
  )
  if (!blocks.length) return null
  return (
    <div className="mt-3 grid gap-2">
      {blocks.map((block) => (
        <section
          key={block.title}
          className="rounded-lg border border-border bg-surface p-3"
          aria-label={block.title}
        >
          <h3 className="flex items-center gap-2 font-semibold">
            <Icon name="schedule" className="size-4 shrink-0" /> {block.title}
          </h3>
          {block.summary && (
            <p className="mt-2 text-sm wrap-anywhere">{block.summary}</p>
          )}
          {!!block.items?.length && (
            <ul className="mt-2 grid gap-2">
              {block.items.map(({ title, detail }, index) => (
                <li key={index} className="border-t border-border pt-2">
                  <p className="font-medium wrap-anywhere">{title}</p>
                  {detail && (
                    <p className="text-xs wrap-anywhere text-muted-foreground">
                      {detail}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
          {(block.href === '/schedule' || block.href === '/profile') && (
            <Link
              to={block.href}
              className="mt-2 inline-block font-medium underline"
            >
              {block.href === '/profile'
                ? 'Открыть профиль'
                : 'Открыть раздел «Пары»'}
            </Link>
          )}
        </section>
      ))}
    </div>
  )
}
