import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router/dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { router } from './router'
import { PwaUpdate } from './pwa-update'
import './styles.css'

const root = document.getElementById('root')
if (!root) throw new Error('Корневой элемент приложения отсутствует')

const queryClient = new QueryClient()

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
      <PwaUpdate />
    </QueryClientProvider>
  </StrictMode>,
)
