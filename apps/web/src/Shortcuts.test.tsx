// The app icon's shortcuts (owner request 2026-12-22).
import { act, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import i18n from './i18n'
import { ACCENTS, ICON_SET } from './lib/accents'
import { SHORTCUTS } from './lib/shortcuts'
import { appIconFiles, saveAccent } from './lib/theme'
import { createFakeServices } from './test/fakeServices'
import { renderApp } from './test/render'
import xml from '../../../android/app/src/main/res/xml/shortcuts.xml?raw'
import en from '../../../android/app/src/main/res/values/strings.xml?raw'
import fr from '../../../android/app/src/main/res/values-fr/strings.xml?raw'

const pictures = Object.keys(import.meta.glob('../public/icons/*/*/shortcut-*.png'))

beforeEach(async () => {
  localStorage.clear()
  document.head.innerHTML = '<link rel="manifest" href="/manifest.webmanifest">'
  await act(() => i18n.changeLanguage('en'))
})
const manifest = () => document.head.querySelector('link[rel=manifest]')?.getAttribute('href')

describe('app icon shortcuts', () => {
  it.each([
    ['/list', 'Shopping List'],
    ['/scan', 'Scan inventory'],
    ['/inventory/update', 'Tell the app'],
  ])('%s opens its screen', async (url, title) => {
    expect(SHORTCUTS.map((s) => s.url)).toContain(url)
    renderApp(createFakeServices({ signedIn: true, household: true }).services, url)
    expect(await screen.findByRole('heading', { level: 1, name: new RegExp(title, 'i') })).toBeInTheDocument()
  })

  it('has a picture in every colour', () => {
    for (const a of ACCENTS) for (const s of SHORTCUTS) expect(pictures).toContain(`../public/icons/${ICON_SET}/${a.id}/shortcut-${s.id}.png`)
  })

  it('follows the language and the colour', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    expect(manifest()).toBe('/manifest-fr.webmanifest')
    act(() => saveAccent('#4da3ff'))
    expect(manifest()).toBe('/manifest-blue-fr.webmanifest')
    await act(() => i18n.changeLanguage('en'))
    expect(manifest()).toBe('/manifest-blue.webmanifest')
    expect(appIconFiles('#ff7a00').manifest).toBe('/manifest.webmanifest')
  })

  it('the Android app has the same ones, with the same names', () => {
    const strings = { en, 'fr-CA': fr }
    expect([...xml.matchAll(/shortcutId="(.*?)"/g)].map((m) => m[1])).toEqual(SHORTCUTS.map((s) => s.id))
    expect([...xml.matchAll(/data="https:\/\/[^/]+(.*?)"/g)].map((m) => m[1])).toEqual(SHORTCUTS.map((s) => s.url))
    for (const s of SHORTCUTS) for (const l of ['en', 'fr-CA'] as const) expect(strings[l]).toContain(`<string name="shortcut_${s.id}">${s.name[l]}</string>`)
  })
})
