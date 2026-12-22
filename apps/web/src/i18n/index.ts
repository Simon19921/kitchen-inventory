import i18n, { type BackendModule } from 'i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import { initReactI18next } from 'react-i18next'
import { linkManifest } from '../lib/theme'

export const SUPPORTED_LANGUAGES = ['en', 'fr-CA'] as const
export type Language = (typeof SUPPORTED_LANGUAGES)[number]

// Each language is its own file: only the person's comes with the start of the app, the other
// follows in the background (or when it is needed). Both are kept for offline use.
const FILES: Record<Language, () => Promise<{ default: object }>> = {
  en: () => import('./locales/en.json'),
  'fr-CA': () => import('./locales/fr-CA.json'),
}

const files: BackendModule = {
  type: 'backend',
  init() {},
  read(language, _namespace, done) {
    FILES[language as Language]().then(
      (file) => done(null, file.default as Record<string, unknown>),
      (error: Error) => done(error, false),
    )
  },
}

/** Resolves when the person's language is here (main.tsx waits for it before the first screen). */
export const i18nReady = i18n
  .use(files)
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    supportedLngs: [...SUPPORTED_LANGUAGES],
    // Any French browser locale (fr, fr-FR, fr-CA...) maps to fr-CA. Both files have the same
    // keys (tested), so French does not need English behind it.
    fallbackLng: (code) => (code?.toLowerCase().startsWith('fr') ? ['fr-CA'] : ['en']),
    nonExplicitSupportedLngs: false,
    detection: { order: ['localStorage', 'navigator'], caches: ['localStorage'], lookupLocalStorage: 'lang' },
    interpolation: { escapeValue: false },
    returnNull: false,
  })

i18n.on('languageChanged', (lng) => {
  document.documentElement.lang = lng
  // The app icon's shortcuts follow the language.
  linkManifest()
})

export default i18n

/** True when this language's texts are here, fetching them if needed. i18next never retries a file
 *  that failed once by itself, and then shows bare keys. */
export async function ensureLanguage(language: Language): Promise<boolean> {
  const here = () => i18n.hasResourceBundle(language, 'translation')
  if (!here()) await i18n.loadLanguages(language).catch(() => undefined)
  if (!here()) await i18n.reloadResources(language).catch(() => undefined)
  return here()
}
