import { describe, expect, it, vi } from 'vitest'

/** The language set up as at a fresh start of the app (the test setup has both loaded). */
async function start(saved: string) {
  localStorage.setItem('lang', saved)
  vi.resetModules()
  // A new library instance: the one the test setup filled has both languages already.
  vi.doMock('i18next', async () => {
    const { default: library } = await vi.importActual<typeof import('i18next')>('i18next')
    return { default: library.createInstance() }
  })
  const { default: i18n, i18nReady } = await import('./i18n')
  await i18nReady
  return i18n
}

describe('loading the languages', () => {
  it('a French start has French at once, without the English file', async () => {
    const i18n = await start('fr-CA')
    expect(i18n.t('common.loading')).toMatch(/Chargement/)
    expect(i18n.hasResourceBundle('en', 'translation')).toBe(false)
  })

  it('switching loads the other language', async () => {
    const i18n = await start('en')
    expect(i18n.hasResourceBundle('fr-CA', 'translation')).toBe(false)
    expect(i18n.t('common.loading')).toMatch(/Loading/)
    await i18n.changeLanguage('fr-CA')
    expect(i18n.t('common.loading')).toMatch(/Chargement/)
  })

  it('a language whose file failed once is fetched again when it is needed', async () => {
    vi.resetModules()
    let tries = 0
    vi.doMock('./i18n/locales/fr-CA.json', () => {
      if (tries++ === 0) throw new Error('no connection')
      return { default: { common: { loading: 'Chargement' } } }
    })
    const i18n = await start('en')
    const { ensureLanguage } = await import('./i18n')
    expect(await ensureLanguage('en')).toBe(true)
    await i18n.loadLanguages('fr-CA')
    expect(i18n.hasResourceBundle('fr-CA', 'translation')).toBe(false)
    expect(await ensureLanguage('fr-CA')).toBe(true)
    await i18n.changeLanguage('fr-CA')
    expect(i18n.t('common.loading')).toBe('Chargement')
    vi.doUnmock('./i18n/locales/fr-CA.json')
  })
})
