import { readFileSync } from 'node:fs'
/// <reference types="vitest/config" />
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA, type ManifestOptions } from 'vite-plugin-pwa'
import { ACCENTS, DEFAULT_ACCENT, ICON_SET } from './src/lib/accents.ts'
import { MANIFEST_LANGUAGES, manifestFile, SHORTCUTS, type ManifestLanguage } from './src/lib/shortcuts.ts'
import pkg from './package.json' with { type: 'json' }
import { headersFile } from './src/lib/securityHeaders.ts'

// Theme colours here must match the tokens in src/index.css.
const BG = '#0F0F0F'

/** The icon's shortcuts in a language, with a colour's pictures. */
const shortcuts = (language: ManifestLanguage, color: string): ManifestOptions['shortcuts'] =>
  SHORTCUTS.map((s) => ({
    name: s.name[language],
    url: s.url,
    icons: (['any', 'maskable'] as const).map((purpose) => ({ src: `icons/${ICON_SET}/${color}/shortcut-${s.id}.png`, sizes: '192x192', type: 'image/png', purpose })),
  }))

const manifest: Partial<ManifestOptions> = {
  id: '/',
  name: 'Kitchen Inventory',
  short_name: 'Kitchen',
  description: 'Keep track. Waste less. Cook better.',
  lang: 'en',
  start_url: '/',
  scope: '/',
  display: 'standalone',
  orientation: 'portrait',
  background_color: BG,
  theme_color: BG,
  icons: [
    { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
    { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
    { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
    { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ].map((i) => ({ ...i, src: `icons/${ICON_SET}/${ACCENTS[0].id}/${i.src}` })),
  // Android: Share → Kitchen Inventory from the browser opens /recipes/link with the page (M7).
  // GET, so the app shell (service worker) opens it like any other screen.
  share_target: { action: '/recipes/link', method: 'GET', params: { title: 'title', text: 'text', url: 'url' } },
  shortcuts: shortcuts('en', ACCENTS[0].id),
}

/**
 * One manifest per accent colour (Settings → Color), the same as the main one but with that
 * colour's icons (public/icons/<ICON_SET>/<id>/, made by scripts/color-icons.mjs). The app links the
 * chosen colour's manifest, so Chrome on Android updates the installed app's icon. The fixed
 * manifest id keeps it the same app. Each also comes with French shortcut names, for the app in
 * French (a manifest has one language).
 */
function colorManifests(): Plugin {
  return {
    name: 'color-manifests',
    apply: 'build',
    generateBundle() {
      for (const a of ACCENTS) {
        const icons = manifest.icons!.map((i) => ({ ...i, src: i.src.replace(`/${ACCENTS[0].id}/`, `/${a.id}/`) }))
        for (const language of MANIFEST_LANGUAGES) {
          const fileName = manifestFile(a.hex === DEFAULT_ACCENT ? '' : a.id, language)
          // The PWA plugin writes the main one.
          if (fileName === 'manifest.webmanifest') continue
          this.emitFile({ type: 'asset', fileName, source: JSON.stringify({ ...manifest, icons, shortcuts: shortcuts(language, a.id) }) })
        }
      }
    },
  }
}

/** Writes dist/_headers (Cloudflare) with the security headers for this build's Supabase project. */
function securityHeaders(supabaseUrl: string | undefined): Plugin {
  return {
    name: 'security-headers',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: '_headers', source: headersFile(supabaseUrl) })
    },
  }
}

/** Opens the connection to the Supabase project while the app's files still download. */
function preconnect(supabaseUrl: string | undefined): Plugin {
  return {
    name: 'preconnect',
    apply: 'build',
    transformIndexHtml() {
      if (!supabaseUrl || !URL.canParse(supabaseUrl)) return []
      return [{ tag: 'link', attrs: { rel: 'preconnect', href: new URL(supabaseUrl).origin, crossorigin: true }, injectTo: 'head' }]
    },
  }
}

/**
 * The language file is asked for by the app's code, so only once all of it has arrived. This small
 * script (the CSP allows no inline one) asks for the person's language alongside it instead. It also
 * holds src/start-check.js, which helps when one of the first files doesn't come.
 */
function languagePreload(): Plugin {
  return {
    name: 'language-preload',
    apply: 'build',
    generateBundle(_options, bundle) {
      const file = (language: string) => {
        const chunk = Object.values(bundle).find((c) => c.type === 'chunk' && c.facadeModuleId?.endsWith(`/locales/${language}.json`))
        if (!chunk) this.error(`no chunk for ${language}`)
        return `/${chunk.fileName}`
      }
      // The same choice as src/i18n: the saved language, else the phone's; any French is fr-CA.
      const source = `(function(){var l;try{l=localStorage.getItem('lang')}catch(e){}var a=document.createElement('link');a.rel='modulepreload';a.href=/^fr/i.test(l||navigator.language)?'${file('fr-CA')}':'${file('en')}';document.head.appendChild(a)})()\n`
      const text = (language: string) => {
        const { start, common } = JSON.parse(readFileSync(`src/i18n/locales/${language}.json`, 'utf8')) as { start: { failed: string }; common: { retry: string } }
        return { failed: start.failed, retry: common.retry }
      }
      const check = readFileSync('src/start-check.js', 'utf8').replace('__TEXT__', () => JSON.stringify({ en: text('en'), fr: text('fr-CA') }))
      this.emitFile({ type: 'asset', fileName: 'lang-preload.js', source: source + check })
    },
    transformIndexHtml() {
      return [{ tag: 'script', attrs: { async: true, src: '/lang-preload.js' }, injectTo: 'head' }]
    },
  }
}

export default defineConfig(({ mode }) => {
  const supabaseUrl: string | undefined = loadEnv(mode, process.cwd(), 'VITE_').VITE_SUPABASE_URL ?? process.env.VITE_SUPABASE_URL
  return {
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version),
      // The commit the build came from (Cloudflare's build sets WORKERS_CI_COMMIT_SHA, GitHub GITHUB_SHA),
      // so an error line says exactly which code it came from.
      __APP_BUILD__: JSON.stringify((process.env.WORKERS_CI_COMMIT_SHA ?? process.env.GITHUB_SHA ?? 'dev').slice(0, 7)),
    },
    build: {
      rolldownOptions: {
        output: {
          // Libraries in their own files: an app update then downloads only the app's code,
          // the phone keeps the cached libraries (they change only when a library is updated).
          codeSplitting: {
            groups: [
              { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler|react-router)[\\/]/, priority: 3 },
              { name: 'supabase', test: /node_modules[\\/](@supabase|tslib|phoenix)[\\/]/, priority: 2 },
              { name: 'vendor', test: /node_modules[\\/]/, priority: 1 },
            ],
          },
        },
      },
    },
    plugins: [
      react(),
      colorManifests(),
      tailwindcss(),
      securityHeaders(supabaseUrl),
      preconnect(supabaseUrl),
      languagePreload(),
      VitePWA({
        // A new version waits for a safe moment to switch (lib/appUpdate.ts), not a reload at any time.
        registerType: 'prompt',
        includeAssets: ['favicon.svg', 'apple-touch-icon-180x180.png'],
        manifest,
        workbox: {
          // Precache the app shell so it opens offline; SPA routes fall back to index.html.
          globPatterns: ['**/*.{js,css,html,svg,png,webp,woff2}'],
          navigateFallback: 'index.html',
          // The Search Suggestions frame is its own page with its own headers, never the app shell.
          navigateFallbackDenylist: [/^\/search-suggestions\//],
          // Expiry alerts: the push and notification-tap handlers (public/push-handler.js).
          importScripts: ['push-handler.js'],
          // The colour icons are only fetched by the phone's launcher (the default ones come with the manifest).
          globIgnores: ['icons/**'],
        },
      }),
    ],
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      testTimeout: 20_000,
    },
  }
})
