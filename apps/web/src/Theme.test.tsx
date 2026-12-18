import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, within } from '@testing-library/react'
import i18n from './i18n'
import faviconFile from '../public/favicon.svg?raw'
import {
  ACCENTS,
  DEFAULT_ACCENT,
  MIN_CONTRAST,
  appIconFiles,
  applyAccent,
  contrast,
  faviconSvg,
  nearestPreset,
  onAccent,
  readableAccent,
  savedAccent,
} from './lib/theme'
import { ICON_SET } from './lib/accents'
import { createFakeServices } from './test/fakeServices'
import { renderApp } from './test/render'

const accentVar = () => document.documentElement.style.getPropertyValue('--color-accent')

beforeEach(async () => {
  localStorage.clear()
  document.documentElement.removeAttribute('style')
  await act(() => i18n.changeLanguage('en'))
})

describe('accent colours', () => {
  it('every preset is readable on the dark cards, and so is the text on it', () => {
    for (const a of ACCENTS) {
      expect(readableAccent(a.hex), a.id).toBe(a.hex)
      expect(contrast(a.hex, onAccent(a.hex)), a.id).toBeGreaterThanOrEqual(MIN_CONTRAST)
    }
  })

  it('a dark custom colour is lightened until it is readable', () => {
    const navy = '#102060'
    const fixed = readableAccent(navy)
    expect(fixed).not.toBe(navy)
    expect(contrast(fixed, '#1a1a1a')).toBeGreaterThanOrEqual(MIN_CONTRAST)
  })

  it('starts orange, and ignores a damaged saved value', () => {
    expect(savedAccent()).toBe('#ff7a00')
    localStorage.setItem('theme:accent', 'not a colour')
    expect(savedAccent()).toBe('#ff7a00')
    applyAccent(savedAccent())
    expect(accentVar()).toBe('#ff7a00')
  })
})

describe('app icon follows the colour', () => {
  const head = () => document.head
  beforeEach(() => {
    head().innerHTML =
      '<link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/apple-touch-icon-180x180.png">' +
      '<link rel="manifest" href="/manifest.webmanifest">'
  })

  it('every colour has its own icon set, in this drawing’s folder', () => {
    const files = Object.keys(import.meta.glob('../public/icons/*/*/*.png'))
    for (const a of ACCENTS) {
      for (const f of ['pwa-64x64.png', 'pwa-192x192.png', 'pwa-512x512.png', 'maskable-icon-512x512.png', 'apple-touch-icon-180x180.png']) {
        expect(files, `${a.id}/${f}`).toContain(`../public/icons/${ICON_SET}/${a.id}/${f}`)
      }
    }
  })

  it('the tab icon is the same drawing as public/favicon.svg', () => {
    const flat = (s: string) => s.replace(/\s+/g, ' ').replace(/> </g, '><').trim().toLowerCase()
    expect(flat(faviconSvg('#FF7A00'))).toBe(flat(faviconFile))
  })

  it('a custom colour uses the icons of the closest preset', () => {
    for (const a of ACCENTS) expect(nearestPreset(a.hex).id).toBe(a.id)
    expect(nearestPreset('#ff8a10').id).toBe('orange')
    expect(nearestPreset('#0040ff').id).toBe('blue')
  })

  it('points the phone to the chosen colour’s manifest and Home Screen icon', () => {
    applyAccent('#4da3ff')
    expect(head().querySelector('link[rel=manifest]')).toHaveAttribute('href', '/manifest-blue.webmanifest')
    expect(head().querySelector('link[rel=apple-touch-icon]')).toHaveAttribute('href', `/icons/${ICON_SET}/blue/apple-touch-icon-180x180.png`)
    expect(decodeURIComponent(head().querySelector('link[rel=icon]')!.getAttribute('href')!)).toContain('stroke="#4da3ff"')

    applyAccent(DEFAULT_ACCENT)
    expect(appIconFiles(DEFAULT_ACCENT).manifest).toBe('/manifest.webmanifest')
    expect(head().querySelector('link[rel=manifest]')).toHaveAttribute('href', '/manifest.webmanifest')
    expect(head().querySelector('link[rel=apple-touch-icon]')).toHaveAttribute('href', `/icons/${ICON_SET}/orange/apple-touch-icon-180x180.png`)
  })
})

describe('Settings → Color', () => {
  it('changes the colour of the whole app at once and remembers it on this phone', async () => {
    renderApp(createFakeServices({ signedIn: true, household: true }).services, '/more/look')
    const group = await screen.findByRole('radiogroup', { name: 'Color' })
    expect(within(group).getByRole('radio', { name: 'Orange' })).toBeChecked()

    fireEvent.click(within(group).getByRole('radio', { name: 'Blue' }))
    expect(within(group).getByRole('radio', { name: 'Blue' })).toBeChecked()
    expect(accentVar()).toBe('#4da3ff')
    expect(document.documentElement.style.getPropertyValue('--color-on-accent')).toBe('#0f0f0f')
    expect(localStorage.getItem('theme:accent')).toBe('#4da3ff')

    fireEvent.click(within(group).getByRole('radio', { name: 'Orange' }))
    expect(localStorage.getItem('theme:accent')).toBeNull()
  })

  it('accepts any colour, made lighter when it would be hard to read', async () => {
    renderApp(createFakeServices({ signedIn: true, household: true }).services, '/more/look')
    fireEvent.change(await screen.findByLabelText('Choose any color'), { target: { value: '#102060' } })
    expect(screen.getByText(/made a little lighter/)).toBeInTheDocument()
    expect(localStorage.getItem('theme:accent')).toBe('#102060')
    expect(accentVar()).toBe(readableAccent('#102060'))
    expect(within(screen.getByRole('radiogroup', { name: 'Color' })).queryByRole('radio', { checked: true })).toBeNull()
  })

  it('is in French too', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    renderApp(createFakeServices({ signedIn: true, household: true }).services, '/more/look')
    const group = await screen.findByRole('radiogroup', { name: 'Couleur' })
    expect(within(group).getByRole('radio', { name: 'Turquoise' })).toBeInTheDocument()
  })
})
