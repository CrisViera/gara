import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import basicSsl from '@vitejs/plugin-basic-ssl'
import { VitePWA } from 'vite-plugin-pwa'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const apiTarget = env.VITE_GARA_API_URL || 'http://127.0.0.1:4050'
  const useHttps = env.VITE_HTTPS !== '0' && env.VITE_HTTPS !== 'false'

  return {
    resolve: {
      alias: {
        '@gara/lib': path.resolve(__dirname, '../src/lib'),
      },
    },
    plugins: [
      vue(),
      ...(useHttps ? [basicSsl()] : []),
      VitePWA({
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.js',
        registerType: 'autoUpdate',
        includeAssets: ['icons/icon-192.png', 'icons/icon-512.png', 'apple-touch-icon.png'],
        injectManifest: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        },
        manifest: {
          name: 'Gara',
          short_name: 'Gara',
          description: 'Gara: tu asistente personal. Habla con ella y actúa en iGym, Mindra, QueFalta y más.',
          theme_color: '#f2fbff',
          background_color: '#f2fbff',
          display: 'standalone',
          orientation: 'portrait-primary',
          lang: 'es',
          start_url: '/',
          scope: '/',
          share_target: {
            action: '/share',
            method: 'POST',
            enctype: 'multipart/form-data',
            params: {
              title: 'title',
              text: 'text',
              url: 'url',
              files: [
                {
                  name: 'media',
                  accept: ['image/*'],
                },
              ],
            },
          },
          categories: ['productivity', 'lifestyle', 'games'],
          shortcuts: [
            {
              name: 'Chat con Gara',
              short_name: 'Gara',
              description: 'Abrir Gara',
              url: '/',
              icons: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
            },
          ],
          icons: [
            {
              src: 'icons/icon-192.png',
              sizes: '192x192',
              type: 'image/png',
            },
            {
              src: 'icons/icon-512.png',
              sizes: '512x512',
              type: 'image/png',
            },
            {
              src: 'icons/icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        devOptions: {
          enabled: false,
          type: 'module',
        },
      }),
    ],
    server: {
      host: true,
      port: 4173,
      https: useHttps,
      proxy: {
        '/api': { target: apiTarget, changeOrigin: true },
        '/health': { target: apiTarget, changeOrigin: true },
      },
    },
  }
})
