import { useEffect } from 'react'
import { matchPath, Outlet, useLocation } from 'react-router'
import { useTranslation } from 'react-i18next'
import { brand } from '@/shared/config/brand'
import { readInternationalCategory } from '@/shared/lib/international-categories'
import { routes } from '@/shared/config/routes'
import type { common } from '@/shared/i18n/common'

const commonTitles: Record<string, keyof typeof common.ru> = {
  [routes.home]: 'home', [routes.welcome]: 'welcomeTitle',
  ...(import.meta.env.VITE_GUEST_DEMO_ENABLED === 'true' ? { [routes.demo]: 'guestTitle' as const } : {}),
  [routes.international]: 'support', [routes.internationalApp]: 'support',
  [routes.assistant]: 'assistantTitle', [routes.schedule]: 'schedule',
  [routes.tasks]: 'studyPlan', [routes.navigation]: 'campuses',
  [routes.documents]: 'documents', [routes.notifications]: 'notifications',
  [routes.profile]: 'profile', [routes.more]: 'more', [routes.settings]: 'settings',
  [routes.admin]: 'adminTitle', [routes.curator]: 'curatorTitle',
}
const authTitles = {
  [routes.login]: 'loginTitle', [routes.register]: 'registerTitle',
  [routes.forgotPassword]: 'passwordRecovery', [routes.resetPassword]: 'newPassword',
  [routes.authCallback]: 'verifyAccount', [routes.socialCallback]: 'verifyAccount', [routes.onboarding]: 'profileSetup',
} as const

export function RouteTitle() {
  const { pathname } = useLocation()
  const { t } = useTranslation('common')
  const { t: authT } = useTranslation('auth')
  const { t: internationalT } = useTranslation('international')
  const { t: studyT } = useTranslation('smartDay')
  const path = pathname.replace(/\/+$/, '') || '/'
  const authKey = authTitles[path as keyof typeof authTitles]
  const commonKey = commonTitles[path]
  const hub = matchPath(routes.international + '/:category', path)
    ?? matchPath(routes.internationalApp + '/:category', path)
  const category = readInternationalCategory(hub?.params.category)
  const title = path === routes.semester ? studyT('semester')
    : category ? internationalT(category) : authKey ? authT(authKey) : commonKey ? t(commonKey)
    : matchPath(routes.assistant, path) || matchPath(routes.chat, path) ? t('assistantTitle') : t('notFound')
  useEffect(() => {
    document.title = title + ' · ' + brand.displayName
  }, [title])
  return <Outlet />
}
