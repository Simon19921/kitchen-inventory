import { defineConfig } from '@vite-pwa/assets-generator/config'
import main from './pwa-assets.config'
import { ACCENTS, DEFAULT_ACCENT } from './src/lib/accents'

// Same icon set as pwa-assets.config.ts, for each non-default accent (scripts/color-icons.mjs).
export default defineConfig({
  ...main,
  images: ACCENTS.filter((a) => a.hex !== DEFAULT_ACCENT).map((a) => `public/icons/${a.id}/favicon.svg`),
})
