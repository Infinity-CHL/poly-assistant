import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: null,
      pwaAssets: { disabled: true },
      includeAssets: ['icons/apple-touch-icon.png'],
      manifest: {
        name: 'Poly Assistant',
        short_name: 'Poly AI',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        lang: 'ru',
        orientation: 'any',
        theme_color: '#f8fafc',
        background_color: '#f8fafc',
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
        globPatterns: ['index.html', 'assets/**/*.{js,css}', 'icons/*.png'],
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
