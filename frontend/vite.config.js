import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import process from 'node:process'

const previewAllowedHosts = [
  'localhost',
  '127.0.0.1',
  ...(process.env.PREVIEW_ALLOWED_HOST ? [process.env.PREVIEW_ALLOWED_HOST] : []),
]

export default defineConfig({
  plugins: [react()],
  preview: {
    host: '127.0.0.1',
    allowedHosts: previewAllowedHosts,
    proxy: {
      '/api': {
        target: process.env.API_PROXY_TARGET || 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
  server: {
    host: '0.0.0.0',
    proxy: {
      '/api': {
        target: process.env.API_PROXY_TARGET || 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
})
