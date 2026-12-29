import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

function serveDirectImportNavigation(): Plugin {
  return {
    name: 'serve-direct-import-navigation',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (req.method === 'GET' && req.url) {
          const requestUrl = new URL(req.url, 'http://localhost')

          // Vite reserves `?url` for asset imports. For a navigation to the
          // app root, only the browser needs the query string; internally the
          // dev server can safely serve the regular SPA entry point.
          if (requestUrl.pathname === '/' && requestUrl.searchParams.has('url')) {
            req.url = '/'
          }
        }
        next()
      })
    },
  }
}

const NO_PREVIEW_HTML = 'no-preview.html'

/** index.html without og:/twitter: tags, served for `/?url=` links. */
function noLinkPreviewHtml(): Plugin {
  const previewMetaTag = /^[ \t]*<meta\b[^>]*\b(?:property|name)\s*=\s*["'](?:og|twitter):[^>]*>[ \t]*\r?\n?/gim
  const previewComment = /^[ \t]*<!--\s*(?:Open Graph|Twitter Card)\s*-->[ \t]*\r?\n?/gim

  return {
    name: 'no-link-preview-html',
    enforce: 'post', // after Vite's HTML plugin
    generateBundle(_options, bundle) {
      const index = bundle['index.html']
      if (!index || index.type !== 'asset') return

      const html = index.source.toString()
      const stripped = html.replace(previewMetaTag, '').replace(previewComment, '')
      if (stripped === html) {
        this.warn(`No og:/twitter: meta tags found in index.html; ${NO_PREVIEW_HTML} is identical.`)
      }

      this.emitFile({ type: 'asset', fileName: NO_PREVIEW_HTML, source: stripped })
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (req.method === 'GET' && req.url) {
          const requestUrl = new URL(req.url, 'http://localhost')
          if (requestUrl.pathname === '/' && requestUrl.searchParams.get('url')) {
            req.url = `/${NO_PREVIEW_HTML}`
          }
        }
        next()
      })
    },
  }
}

export default defineConfig({
  define: {
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(process.env.npm_package_version)
  },
  plugins: [
    serveDirectImportNavigation(),
    noLinkPreviewHtml(),
    react(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['pwa-icons/icon-192.png', 'pwa-icons/icon-512.png'],
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,png,svg,ico,json,woff,woff2}'],
        globIgnores: [NO_PREVIEW_HTML]
      },
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      manifest: {
        id: '/',
        name: 'Skedz',
        short_name: 'Skedz',
        description: 'Offline-first congress schedule viewer PWA',
        categories: ['productivity', 'utilities'],
        lang: 'en',
        dir: 'ltr',
        orientation: 'portrait-primary',
        scope: '/',
        theme_color: '#10171e',
        background_color: '#10171e',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/pwa-icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/pwa-icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/pwa-icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
          { src: '/pwa-icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'monochrome' }
        ]
      },
      workbox: {
        // App shell precache is handled automatically by vite-plugin-pwa.
        // Runtime caching for schedule JSON endpoints (best-effort).
        runtimeCaching: [
          {
            // Cache any URL ending with schedule.json (works for CCC, frab-derived feeds, etc.)
            urlPattern: /\/schedule\.json(\?.*)?$/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'schedule-json',
              expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 30 } // 30 days
            }
          }
        ]
      }
    })
  ],
  build: {
    sourcemap: false
  }
})
