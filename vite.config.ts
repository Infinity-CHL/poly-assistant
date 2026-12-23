import { existsSync, readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { googleReleaseEnv } from './scripts/release/release-plan.ts'
import { assistantApiOrigin } from './src/shared/config/assistant-api'
import { brand } from './src/shared/config/brand'
import { themeBootstrap, themeColors } from './src/shared/theme/preferences'

const authNavigation = /^\/(?:welcome|login|register|forgot-password|reset-password|demo)?\/?(?:\?.*)?$/

export default defineConfig(({ command, mode }) => {
  const apiOrigin = assistantApiOrigin(
    process.env.VITE_ASSISTANT_API_URL ?? loadEnv(mode, process.cwd(), 'VITE_ASSISTANT_API_URL')
      .VITE_ASSISTANT_API_URL,
  )
  if (
    command === 'build' &&
    process.env.VERCEL_ENV === 'production' &&
    !apiOrigin
  )
    throw new Error(
      'Укажи VITE_ASSISTANT_API_URL в production-окружении Vercel.',
    )
  const backendEnv = new URL('./.env.server.local', import.meta.url)
  const localBackendPort = command === 'serve' && existsSync(backendEnv)
    ? parseEnv(readFileSync(backendEnv, 'utf8')).ASSISTANT_PORT
    : undefined
  const rawPort =
    process.env.ASSISTANT_PORT ??
    localBackendPort ??
    loadEnv(mode, process.cwd(), 'ASSISTANT_PORT').ASSISTANT_PORT ??
    '8787'
  const port = Number(rawPort)
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error('Некорректный ASSISTANT_PORT.')
  if (mode === 'oauth-preview' && process.env.VERCEL_ENV === 'production')
    throw new Error('OAuth preview is restricted to isolated environments')
  const publicEnv = loadEnv(mode, process.cwd(), 'VITE_')
  if (command === 'build' && process.env.VERCEL_ENV === 'production' &&
    !/^0x[\w-]+$/.test((process.env.VITE_TURNSTILE_SITE_KEY ?? publicEnv.VITE_TURNSTILE_SITE_KEY ?? '').trim()))
    throw new Error('Production requires a non-test Turnstile site key')
  return {
    define: {
      __OAUTH_DEPLOYMENT__: JSON.stringify(process.env.VERCEL_ENV ?? ''),
      __OAUTH_ACCEPTED__: command === 'build' && process.env.VERCEL_ENV === 'production' &&
        googleReleaseEnv(process.env).VITE_GOOGLE_OAUTH_ENABLED === 'true',
    },
    server: {
      fs: {
        deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/server/**'],
      },
      proxy: {
        '^/api/(?:assistant|schedule)(?:/|$)': {
          target: 'http://127.0.0.1:' + port,
          changeOrigin: true,
        },
      },
    },
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('/node_modules/@supabase/')) return 'supabase'
            if (/\/node_modules\/(?:react|react-dom|scheduler)\//.test(id)) return 'react-runtime'
          },
        },
      },
    },
    plugins: [
      {
        name: 'poly-brand-metadata',
        transformIndexHtml: {
          order: 'pre',
          handler(html) {
            return html
              .replaceAll('__POLY_NAME__', brand.fullName)
              .replace('__POLY_SHORT_NAME__', brand.shortName)
              .replaceAll('__POLY_DESCRIPTION__', brand.tagline)
              .replace('__POLY_THEME_COLOR__', themeColors.light)
              .replace('/* POLY_THEME_BOOTSTRAP */', themeBootstrap())
          },
        },
      },
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        injectRegister: null,
        pwaAssets: { disabled: true },
        includeAssets: ['icons/apple-touch-icon.png', 'icons/favicon.svg'],
        manifest: {
          name: brand.fullName,
          short_name: brand.shortName,
          description: brand.tagline,
          display: 'standalone',
          id: '/',
          start_url: '/',
          scope: '/',
          lang: 'ru',
          orientation: 'any',
          theme_color: themeColors.light,
          background_color: themeColors.light,
          icons: [
            { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
            {
              src: '/icons/icon-maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: [
            'index.html',
            'assets/**/*.{js,css,woff2,svg}',
            'icons/*.{png,svg}',
          ],
          navigateFallback: 'index.html',
          navigateFallbackDenylist: [
            authNavigation,
            /^\/(?:api|auth|rest|storage|functions|assets|icons)(?:\/|$)/,
            /\/[^/]+\.[^/]+$/,
          ],
          runtimeCaching: [{
            urlPattern: ({ request, sameOrigin, url }) => request.mode === 'navigate' &&
              sameOrigin && /^\/(?:welcome|login|register|forgot-password|reset-password|demo)?\/?$/.test(url.pathname),
            handler: 'NetworkOnly',
            options: { precacheFallback: { fallbackURL: 'index.html' } },
          }],
          importScripts: [
            '/poly-sw-auth-navigation.js',
            ...(process.env.VITE_WEB_PUSH_ENABLED === 'true' || publicEnv.VITE_WEB_PUSH_ENABLED === 'true'
              ? ['/poly-push.js']
              : []),
          ],
        },
      }),
    ],
  }
})
