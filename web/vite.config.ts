import { existsSync, readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// The web app is a static site: the Python core runs in the browser (Pyodide),
// so no server ever sees the user's data. `npm run prepare-python` (run
// automatically before `dev` and `build`) puts the runtime and the core into public/.
const MANIFEST = new URL('./public/py/manifest.json', import.meta.url)
if (!existsSync(MANIFEST)) throw new Error('public/py/manifest.json is missing: run `npm run prepare-python` first.')
const python = JSON.parse(readFileSync(MANIFEST, 'utf8')) as { wheel: string; pyodide: string; packages: string[] }

// GitHub Pages serves the app from /<repository>/; set BASE_PATH accordingly when building.
const base = process.env.BASE_PATH ?? '/'

const THEME_COLOR = '#0b0f14'

/**
 * A strict Content Security Policy for the production page: scripts, styles, fonts
 * and data only from the app itself; the only other host the page may talk to is
 * MusicBrainz (for the optional, opt-in genre lookup). Not used by the dev server,
 * which injects inline scripts.
 */
function contentSecurityPolicy(): Plugin {
  const policy = [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self' https://musicbrainz.org",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ')
  return {
    name: 'content-security-policy',
    apply: 'build',
    transformIndexHtml: (html) => html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`),
  }
}

export default defineConfig({
  base,
  define: {
    __CORE_WHEEL__: JSON.stringify(python.wheel),
    __PYODIDE_DIR__: JSON.stringify(python.pyodide),
    __PY_PACKAGES__: JSON.stringify(python.packages),
  },
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  plugins: [
    react(),
    contentSecurityPolicy(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icons/*.svg', 'icons/*.png'],
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,webmanifest}'],
        globIgnores: ['pyodide/**', 'py/**'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
      manifest: {
        id: base,
        name: 'My Spotify Wrapped',
        short_name: 'My Wrapped',
        description: 'Your listening statistics from your Spotify data export, computed privately in your browser.',
        lang: 'en',
        start_url: base,
        scope: base,
        display: 'standalone',
        display_override: ['window-controls-overlay', 'standalone'],
        orientation: 'any',
        theme_color: THEME_COLOR,
        background_color: THEME_COLOR,
        categories: ['music', 'entertainment', 'lifestyle'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icons/icon.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
        // "Open with" for the installed desktop app.
        file_handlers: [
          { action: base, accept: { 'application/zip': ['.zip'], 'application/json': ['.json'] } },
        ],
        // The Android share sheet: share the downloaded export ZIP to the app.
        share_target: {
          action: `${base}share-target`,
          method: 'POST',
          enctype: 'multipart/form-data',
          params: { files: [{ name: 'files', accept: ['application/zip', 'application/json', '.zip', '.json'] }] },
        },
        launch_handler: { client_mode: 'focus-existing' },
      } as Record<string, unknown>,
    }),
  ],
})
