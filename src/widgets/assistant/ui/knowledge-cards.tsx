import { Link } from 'react-router'
import type { AssistantMetadata } from '@/shared/lib/assistant-response'
import { Icon } from '@/shared/ui/icon'

export function KnowledgeCards({ metadata }: { metadata: AssistantMetadata }) {
  return (
    <div className="mt-3 grid gap-2">
      {metadata.blocks
        .filter((block) => block.type === 'document')
        .map((block) => (
          <details
            key={block.title}
            className="rounded-lg border border-border bg-surface p-3"
          >
            <summary className="cursor-pointer font-semibold">
              <Icon name="documents" className="mr-2 inline size-4" />
              {block.title}
            </summary>
            {block.summary && <p className="mt-2">{block.summary}</p>}
            {!!block.items?.length && (
              <ol className="mt-2 list-decimal space-y-1 pl-5">
                {block.items.map(({ title }, index) => (
                  <li key={index}>{title}</li>
                ))}
              </ol>
            )}
            {block.href === '/documents' && (
              <Link
                className="mt-2 inline-block font-medium underline"
                to={block.href}
              >
                Открыть раздел «Документы»
              </Link>
            )}
          </details>
        ))}
      {!!metadata.sources.length && (
        <ul
          aria-label="Официальные источники"
          className="grid gap-1 text-xs text-muted-foreground"
        >
          {metadata.sources.map((source) => (
            <li key={source.url + '#' + source.verifiedOn}>
              <a
                href={source.url}
                target="_blank"
                rel="noopener noreferrer"
                className="underline"
              >
                {source.title}
              </a>
              {source.verifiedOn && (
                <>
                  {' '}
                  · Проверено{' '}
                  <time dateTime={source.verifiedOn}>
                    {source.verifiedOn.split('-').reverse().join('.')}
                  </time>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
