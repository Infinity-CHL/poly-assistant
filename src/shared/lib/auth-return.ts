import { routes } from '../config/routes.ts'
import { readInternationalCategory } from './international-categories.ts'
import { readUuid, validCalendarDate } from './data-validation.ts'
import { readTaskView } from './task-view-link.ts'
import { readInternationalTaskTemplate } from './international-task-template.ts'

export function safeDestination(value: unknown) {
  if (typeof value !== 'string') return '/'
  const withoutHash = value.split('#', 1)[0] ?? ''
  const [rawPath, search] = withoutHash.split('?', 2)
  const params = new URLSearchParams(search)
  const path = /^\/assistant(?:\/[a-f0-9-]+)?\/?$/i.test(rawPath ?? '')
    ? rawPath?.toLowerCase().replace(/\/$/, '')
    : rawPath
  if (path === routes.schedule) {
    const date = params.get('date')
    if (validCalendarDate(date)) return routes.schedule + '?date=' + date
  }
  if (path === routes.tasks) {
    const query = new URLSearchParams()
    const view = readTaskView(params.get('view'))
    const template = readInternationalTaskTemplate(params.get('template'))
    if (view) query.set('view', view)
    if (template) query.set('template', template)
    if (query.size) return routes.tasks + '?' + query.toString()
  }
  if (path === routes.assistant) {
    const topic = readInternationalCategory(params.get('topic'))
    if (topic) return routes.assistant + '?topic=' + topic
  }
  const valid = [
    '/',
    '/assistant',
    '/schedule',
    routes.semester,
    '/tasks',
    '/navigation',
    '/documents',
    '/notifications',
    '/profile',
    '/more',
    routes.internationalApp,
    '/settings',
  ]
  return path &&
    (valid.includes(path) ||
      (path.startsWith(routes.internationalApp + '/') &&
        readInternationalCategory(path.slice(routes.internationalApp.length + 1))) ||
      (path.startsWith('/assistant/') &&
        readUuid(path.slice('/assistant/'.length))))
    ? path
    : '/'
}
