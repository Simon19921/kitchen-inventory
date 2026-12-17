import i18n from 'i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import { initReactI18next } from 'react-i18next'
import en from './locales/en.json'
import frCA from './locales/fr-CA.json'

export const SUPPORTED_LANGUAGES = ['en', 'fr-CA'] as const
export type Language = (typeof SUPPORTED_LANGUAGES)[number]

void i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: { en: { translation: en }, 'fr-CA': { translation: frCA } },
    supportedLngs: [...SUPPORTED_LANGUAGES],
    // Any French browser locale (fr, fr-FR, fr-CA...) maps to fr-CA.
    fallbackLng: (code) => (code?.toLowerCase().startsWith('fr') ? ['fr-CA', 'en'] : ['en']),
    nonExplicitSupportedLngs: false,
    detection: { order: ['localStorage', 'navigator'], caches: ['localStorage'], lookupLocalStorage: 'lang' },
    interpolation: { escapeValue: false },
    returnNull: false,
  })

i18n.on('languageChanged', (lng) => {
  document.documentElement.lang = lng
})

export default i18n
