import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  envDir: false,
  publicDir: false,
  plugins: [react(), tailwindcss()],
  optimizeDeps: { include: ['motion/react', 'flubber', '@rive-app/react-canvas', '@rive-app/canvas'] },
  resolve: { alias: { '@': fileURLToPath(new URL('../../src', import.meta.url)) } },
  server: { host: '127.0.0.1', port: Number(process.env.PERSONA_PORT || 4177), strictPort: true, fs: { allow: [fileURLToPath(new URL('../..', import.meta.url))] } },
})
