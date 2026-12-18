/// <reference types="vitest/config" />
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA, type ManifestOptions } from 'vite-plugin-pwa'
import pkg from './package.json' with { type: 'json' }
import { headersFile } from './src/lib/securityHeaders.ts'

// Theme colours here must match the tokens in src/index.css.
const BG = '#0F0F0F'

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
  ],
  // Android: Share → Kitchen Inventory from the browser opens /recipes/link with the page (M7).
  // GET, so the app shell (service worker) opens it like any other screen.
  share_target: { action: '/recipes/link', method: 'GET', params: { title: 'title', text: 'text', url: 'url' } },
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

export default defineConfig(({ mode }) => ({
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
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
    tailwindcss(),
    securityHeaders(loadEnv(mode, process.cwd(), 'VITE_').VITE_SUPABASE_URL ?? process.env.VITE_SUPABASE_URL),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon-180x180.png'],
      manifest,
      workbox: {
        // Precache the app shell so it opens offline; SPA routes fall back to index.html.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: 'index.html',
        // The Search Suggestions frame is its own page with its own headers, never the app shell.
        navigateFallbackDenylist: [/^\/search-suggestions\//],
        // Expiry alerts: the push and notification-tap handlers (public/push-handler.js).
        importScripts: ['push-handler.js'],
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
  },
}))
