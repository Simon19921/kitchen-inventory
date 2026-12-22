// The app icon's shortcuts (touch and hold the icon; owner request 2026-12-22). Chrome on Android
// shows three, in this order. No browser code here: the build config (the manifests) and the icon
// generator (scripts/color-icons.mjs) import this list. The Android app has the same ones
// (android/app/src/main/res/xml/shortcuts.xml).
export const SHORTCUTS = [
  {
    id: 'list',
    url: '/list',
    name: { en: 'Shopping list', 'fr-CA': 'Liste d’épicerie' },
    // The same drawings as components/icons.tsx: the cart, the camera, the speech bubble.
    drawing: '<path d="M2.5 3.5h2.5l2.3 11h11l2-7.5H6.2"/><circle cx="9" cy="19.5" r="1.5"/><circle cx="17" cy="19.5" r="1.5"/>',
  },
  {
    id: 'scan',
    url: '/scan',
    name: { en: 'Take photos', 'fr-CA': 'Prendre des photos' },
    drawing:
      '<path d="M3 8.5A1.5 1.5 0 0 1 4.5 7h2.8l1.6-2.5h6.2L16.7 7h2.8A1.5 1.5 0 0 1 21 8.5v10a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/><circle cx="12" cy="13.5" r="3.5"/>',
  },
  {
    id: 'change',
    url: '/inventory/update',
    name: { en: 'Type a change', 'fr-CA': 'Écrire un changement' },
    drawing: '<path d="M4 5h16v11H9l-5 4z"/>',
  },
] as const

/** Each language's manifest: the same app, only the shortcuts' names change. */
export const MANIFEST_LANGUAGES = ['en', 'fr-CA'] as const
export type ManifestLanguage = (typeof MANIFEST_LANGUAGES)[number]

/** The manifest's file for a colour and a language ("" is the default colour). */
export const manifestFile = (color: string, language: ManifestLanguage) =>
  `manifest${color && `-${color}`}${language === 'en' ? '' : '-fr'}.webmanifest`

/** The shortcut's picture as SVG: the drawing in the accent colour on the app's background, clear of
 *  the edges that Android cuts to its icon shape. */
export const shortcutSvg = (drawing: string, accent: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" fill="#0F0F0F"/>` +
  `<g transform="translate(12 12)" fill="none" stroke="${accent}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${drawing}</g></svg>`
