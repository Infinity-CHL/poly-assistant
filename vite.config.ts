import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { brand } from './src/shared/config/brand'
import { themeBootstrap, themeColors } from './src/shared/theme/preferences'

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/@supabase/')) return 'supabase'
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
            .replace('__POLY_NAME__', brand.fullName)
            .replace('__POLY_DESCRIPTION__', brand.tagline)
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
          /^\/(?:api|auth|rest|storage|functions|assets|icons)(?:\/|$)/,
          /\/[^/]+\.[^/]+$/,
        ],
        runtimeCaching: [],
      },
    }),
  ],
})
