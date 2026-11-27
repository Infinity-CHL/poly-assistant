import { lazy } from 'react'
import { createBrowserRouter } from 'react-router'
import { routes } from '@/shared/config/routes'
import { AppLayout } from '@/widgets/app-layout'

export const router = createBrowserRouter([
  {
    Component: AppLayout,
    children: [
      { path: routes.home, Component: lazy(() => import('@/pages/home')) },
      { path: routes.login, Component: lazy(() => import('@/pages/login')) },
      {
        path: routes.register,
        Component: lazy(() => import('@/pages/register')),
      },
      {
        path: routes.onboarding,
        Component: lazy(() => import('@/pages/onboarding')),
      },
      {
        path: routes.assistant,
        Component: lazy(() => import('@/pages/assistant')),
      },
      { path: routes.chat, Component: lazy(() => import('@/pages/chat')) },
      {
        path: routes.schedule,
        Component: lazy(() => import('@/pages/schedule')),
      },
      { path: routes.tasks, Component: lazy(() => import('@/pages/tasks')) },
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
        path: routes.profile,
        Component: lazy(() => import('@/pages/profile')),
      },
      { path: '*', Component: lazy(() => import('@/pages/not-found')) },
    ],
  },
])
