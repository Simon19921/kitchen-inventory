/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA, type ManifestOptions } from 'vite-plugin-pwa'
import type { Plugin } from 'vite'
import { ACCENTS, DEFAULT_ACCENT } from './src/lib/accents'
import pkg from './package.json' with { type: 'json' }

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
}

/**
 * One manifest per accent colour (Settings → Color), the same as the main one but with that
 * colour's icons (public/icons/<id>/, made by scripts/color-icons.mjs). The app links the
 * chosen colour's manifest, so Chrome on Android updates the installed app's icon. The fixed
 * manifest id keeps it the same app.
 */
function colorManifests(): Plugin {
  return {
    name: 'color-manifests',
    apply: 'build',
    generateBundle() {
      for (const a of ACCENTS.filter((x) => x.hex !== DEFAULT_ACCENT)) {
        const icons = manifest.icons!.map((i) => ({ ...i, src: `icons/${a.id}/${i.src}` }))
        this.emitFile({ type: 'asset', fileName: `manifest-${a.id}.webmanifest`, source: JSON.stringify({ ...manifest, icons }) })
      }
    },
  }
}

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [
    react(),
    colorManifests(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon-180x180.png'],
      manifest,
      workbox: {
        // Precache the app shell so it opens offline; SPA routes fall back to index.html.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: 'index.html',
        // Icons of the other accent colours are only fetched by the phone's launcher.
        globIgnores: ['icons/**'],
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
  },
})
