import { useEffect } from 'react'
import { Outlet, useLocation } from 'react-router'
import { useTranslation } from 'react-i18next'
import { brand } from '@/shared/config/brand'
import { routes } from '@/shared/config/routes'
import type { common } from '@/shared/i18n/common'
import type { auth } from '@/shared/i18n/auth'

const commonTitles: Record<string, keyof typeof common.ru> = {
  [routes.home]: 'home', [routes.welcome]: 'welcomeTitle',
  [routes.international]: 'support', [routes.internationalApp]: 'support',
  [routes.assistant]: 'assistantTitle', [routes.schedule]: 'schedule',
  [routes.tasks]: 'studyPlan', [routes.navigation]: 'campuses',
  [routes.documents]: 'documents', [routes.notifications]: 'notifications',
  [routes.profile]: 'profile', [routes.more]: 'more', [routes.settings]: 'settings',
  [routes.admin]: 'adminTitle', [routes.curator]: 'curatorTitle',
}
const authTitles: Record<string, keyof typeof auth.ru> = {
  [routes.login]: 'loginTitle', [routes.register]: 'registerTitle',
  [routes.forgotPassword]: 'passwordRecovery', [routes.resetPassword]: 'newPassword',
  [routes.authCallback]: 'verifyAccount', [routes.onboarding]: 'profileSetup',
}

export function RouteTitle() {
  const { pathname } = useLocation()
  const { t } = useTranslation('common')
  const { t: authT } = useTranslation('auth')
  const path = pathname.replace(/\/+$/, '') || '/'
  const authKey = authTitles[path]
  const commonKey = commonTitles[path]
  const title = authKey ? authT(authKey) : commonKey ? t(commonKey)
    : path.startsWith(routes.assistant + '/') ? t('assistantTitle') : t('notFound')
  useEffect(() => {
    document.title = title + ' · ' + brand.displayName
  }, [title])
  return <Outlet />
}
