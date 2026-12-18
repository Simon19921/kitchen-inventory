import type { Language } from '../services/types'

/** The language the AI writes item names and questions in. */
export function aiLanguage(resolved: string | undefined): Language {
  return resolved === 'fr-CA' ? 'fr-CA' : 'en'
}
