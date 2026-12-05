import { i18n } from '@/shared/i18n'
import { isAccessError, shouldRetryQuery } from '@/shared/api/query-errors'
import { StrictMode, Suspense } from 'react'
import { AuthProvider } from '@/features/auth'
import { initPwaInstall } from '@/features/pwa-install'
import { ThemeProvider } from '@/shared/theme/theme-provider'
import { LoadingState } from '@/shared/ui/states'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router/dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { router } from './router'
import { initFocusInput } from './focus-input'
import { PwaUpdate } from './pwa-update'
import './styles.css'

const root = document.getElementById('root')
if (!root) throw new Error('Корневой элемент приложения отсутствует')

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: shouldRetryQuery,
      retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 2000),
      refetchOnWindowFocus: false,
      retryOnMount: false,
      refetchOnMount: (query) => !isAccessError(query.state.error),
      refetchOnReconnect: (query) => !isAccessError(query.state.error),
    },
  },
})
queryClient.setQueryDefaults(['schedule'], { gcTime: Infinity })
queryClient.setQueryDefaults(['student-tasks'], { gcTime: Infinity })
queryClient.setQueryDefaults(['student-inbox'], { gcTime: Infinity })

initFocusInput()
initPwaInstall()

createRoot(root).render(
  <StrictMode>
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <Suspense
            fallback={
              <main className="p-4">
                <LoadingState label={i18n.t('loadingPage')} />
              </main>
            }
          >
            <RouterProvider router={router} />
          </Suspense>
          <PwaUpdate />
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  </StrictMode>,
)
