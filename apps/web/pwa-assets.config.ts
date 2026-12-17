import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config'

// Run `npm run generate-pwa-assets -w apps/web` after changing public/favicon.svg.
export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    ...minimal2023Preset,
    maskable: { ...minimal2023Preset.maskable, padding: 0.3, resizeOptions: { background: '#0F0F0F' } },
    apple: { ...minimal2023Preset.apple, padding: 0.3, resizeOptions: { background: '#0F0F0F' } },
  },
  images: ['public/favicon.svg'],
})
