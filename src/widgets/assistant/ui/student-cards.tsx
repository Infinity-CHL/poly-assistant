import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { routes } from '@/shared/config/routes'
import type { AssistantMetadata } from '@/shared/lib/assistant-response'
import { isScheduleHref, scheduleHref } from '@/shared/lib/schedule-link'
import { isTaskViewHref } from '@/shared/lib/task-view-link'
import { ButtonLink } from '@/shared/ui/button'
import { Icon } from '@/shared/ui/icon'

export function StudentCards({ metadata }: { metadata: AssistantMetadata }) {
  const { t } = useTranslation()
  const { t: studyT } = useTranslation('smartDay')
  const blocks = metadata.blocks.filter(
    ({ type }) =>
      type === 'schedule' ||
      type === 'lesson' ||
      type === 'free_time' ||
      type === 'tasks' ||
      type === 'campus',
  )
  if (!blocks.length) return null
  return (
    <div className="mt-3 grid gap-2">
      {blocks.map((block) => (
        <section
          key={block.title}
          className="assistant-card"
          aria-label={block.title}
        >
          <h3 className="assistant-card-heading">
            <Icon
              name={
                block.type === 'tasks'
                  ? 'tasks'
                  : block.type === 'campus'
                    ? 'navigation'
                    : 'schedule'
              }
              className="size-4 shrink-0"
            />{' '}
            {block.title}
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
          {block.type === 'campus' && (block.mapHref || block.routeHref) && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {block.mapHref && (
                <ButtonLink
                  variant="outline"
                  to={block.mapHref}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t('mapAction')} <Icon name="external" className="size-4" />
                </ButtonLink>
              )}
              {block.routeHref && (
                <ButtonLink
                  variant="secondary"
                  to={block.routeHref}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t('routeAction')} <Icon name="external" className="size-4" />
                </ButtonLink>
              )}
            </div>
          )}
          {block.href && (isScheduleHref(block.href) ||
            block.href === routes.semester ||
            block.href === '/profile' ||
            (block.type === 'tasks' && isTaskViewHref(block.href)) ||
            block.href === '/navigation') && (
            <Link
              to={block.href === '/schedule' ? scheduleHref(metadata.context.date) : block.href}
              className="assistant-card-link mt-2 inline-block"
            >
              {block.href === '/profile'
                ? t('openProfile')
                : block.href === routes.semester
                  ? studyT('semester')
                : isTaskViewHref(block.href)
                  ? t('openStudyPlan')
                  : block.href === '/navigation'
                    ? t('openCampuses')
                    : t('openClasses')}
            </Link>
          )}
        </section>
      ))}
    </div>
  )
}
