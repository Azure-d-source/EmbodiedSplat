import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'SPATIAL_')
  const target = env.SPATIAL_API_URL || 'http://127.0.0.1:8000'
  const proxyEntry = {
    target,
    changeOrigin: true,
    configure: (proxyServer: { on: (event: string, cb: (proxyReq: { getHeader: (k: string) => unknown; setHeader: (k: string, v: string) => void }) => void) => void }) => {
      proxyServer.on('proxyReq', (proxyReq) => {
        if (proxyReq.getHeader('origin')) {
          proxyReq.setHeader('origin', target)
        }
      })
    },
  }
  const proxy = Object.fromEntries(
    ['/api', '/docs', '/openapi.json'].map((path) => [path, proxyEntry]),
  )
  return {
    plugins: [react(), tailwindcss()],
    server: { proxy },
    preview: { proxy },
    build: {
      manifest: true,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.replaceAll('\\', '/').includes('/node_modules/three/')) return 'three'
          },
        },
      },
    },
  }
})
