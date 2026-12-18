import { defineConfig } from '@vite-pwa/assets-generator/config'
import main from './pwa-assets.config'
import { ACCENTS, ICON_SET } from './src/lib/accents'

// Same icon set as pwa-assets.config.ts, for each accent (scripts/color-icons.mjs).
export default defineConfig({
  ...main,
  images: ACCENTS.map((a) => `public/icons/${ICON_SET}/${a.id}/favicon.svg`),
})
