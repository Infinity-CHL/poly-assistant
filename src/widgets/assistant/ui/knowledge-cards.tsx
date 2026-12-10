import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { AssistantMetadata } from '@/shared/lib/assistant-response'
import { Icon } from '@/shared/ui/icon'

export function KnowledgeCards({ metadata }: { metadata: AssistantMetadata }) {
  const { t } = useTranslation()
  const documents = metadata.blocks.filter((block) => block.type === 'document')
  if (!documents.length && !metadata.sources.length) return null
  return (
    <div className="mt-3 grid gap-2">
      {documents.map((block) => (
        <details key={block.title} className="assistant-card motion-disclosure">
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
              className="assistant-card-link mt-2 inline-block"
              to={block.href}
            >
              {t('openKnowledge')}
            </Link>
          )}
        </details>
      ))}
      {!!metadata.sources.length && (
        <ul
          aria-label={t('officialSources')}
          className="grid min-w-0 gap-2 rounded-lg bg-surface px-3 py-2 text-xs wrap-anywhere text-muted-foreground"
        >
          {metadata.sources.map((source) => (
            <li key={source.url + '#' + source.verifiedOn}>
              <a
                href={source.url}
                target="_blank"
                rel="noopener noreferrer"
                className="assistant-card-link"
              >
                {source.title}
              </a>
              {source.verifiedOn && (
                <>
                  <span className="block">
                    {t('knowledgeVerified')}{' '}
                    <time dateTime={source.verifiedOn}>
                      {source.verifiedOn.split('-').reverse().join('.')}
                    </time>
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
