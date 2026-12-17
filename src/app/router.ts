import { lazy } from 'react'
import { RouteTitle } from './route-title'
import { createBrowserRouter, type RouteObject } from 'react-router'
import { routes } from '@/shared/config/routes'
import {
  OnboardingGuard,
  ProtectedRoute,
  PublicOnlyRoute,
} from '@/features/auth'

const InternationalPage = lazy(() => import('@/pages/international'))

const AuthLayout = lazy(() =>
  import('@/features/auth/auth-layout').then(({ AuthLayout }) => ({ default: AuthLayout })),
)

const AppLayout = lazy(() =>
  import('@/widgets/app-layout').then(({ AppLayout }) => ({ default: AppLayout })),
)
const StaffLayout = lazy(() =>
  import('@/widgets/staff-layout').then(({ StaffLayout }) => ({ default: StaffLayout })),
)

const children: RouteObject[] = [
  { path: routes.welcome, Component: lazy(() => import('@/pages/welcome')) },
  ...(import.meta.env.VITE_GUEST_DEMO_ENABLED === 'true'
    ? [{ path: routes.demo, Component: lazy(() => import('@/pages/demo')) }]
    : []),
  {
    path: routes.international + '/:category?',
    Component: InternationalPage,
  },
  {
    Component: AuthLayout,
    children: [
      {
        Component: PublicOnlyRoute,
        children: [
          {
            path: routes.login,
            Component: lazy(() => import('@/pages/login')),
          },
          {
            path: routes.register,
            Component: lazy(() => import('@/pages/register')),
          },
          {
            path: routes.forgotPassword,
            Component: lazy(() => import('@/pages/forgot-password')),
          },
        ],
      },
      {
        path: routes.authCallback,
        Component: lazy(() => import('@/pages/auth-callback')),
      },
      {
        path: routes.socialCallback,
        Component: lazy(() => import('@/pages/social-callback')),
      },
      {
        path: routes.resetPassword,
        Component: lazy(() => import('@/pages/reset-password')),
      },
      {
        Component: OnboardingGuard,
        children: [
          {
            path: routes.onboarding,
            Component: lazy(() => import('@/pages/onboarding')),
          },
        ],
      },
      { path: '*', Component: lazy(() => import('@/pages/not-found')) },
    ],
  },
  {
    Component: ProtectedRoute,
    children: [
      ...(import.meta.env.VITE_STAFF_CONSOLE_ENABLED === 'true'
        ? [
            {
              Component: StaffLayout,
              children: [
                {
                  path: routes.admin,
                  Component: lazy(() => import('@/pages/admin')),
                },
                {
                  path: routes.curator,
                  Component: lazy(() => import('@/pages/curator')),
                },
              ],
            },
          ]
        : []),
      {
        Component: AppLayout,
        children: [
          {
            path: routes.internationalApp + '/:category?',
            Component: InternationalPage,
          },
          { path: routes.home, Component: lazy(() => import('@/pages/home')) },
          {
            path: routes.assistant,
            Component: lazy(() => import('@/pages/assistant')),
          },
          { path: routes.chat, Component: lazy(() => import('@/pages/chat')) },
          {
            path: routes.schedule,
            Component: lazy(() => import('@/pages/schedule')),
          },
          {
            path: routes.semester,
            Component: lazy(() => import('@/pages/semester')),
          },
          {
            path: routes.tasks,
            Component: lazy(() => import('@/pages/tasks')),
          },
          {
            path: routes.navigation,
            Component: lazy(() => import('@/pages/navigation')),
          },
          {
            path: routes.documents,
            Component: lazy(() => import('@/pages/documents')),
          },
          {
            path: routes.notifications,
            Component: lazy(() => import('@/pages/notifications')),
          },
          {
            path: routes.more,
            Component: lazy(() => import('@/pages/more')),
          },
          {
            path: routes.settings,
            Component: lazy(() => import('@/pages/settings')),
          },
          {
            path: routes.profile,
            Component: lazy(() => import('@/pages/profile')),
          },
        ],
      },
    ],
  },
]

export const router = createBrowserRouter([{ Component: RouteTitle, children }])
