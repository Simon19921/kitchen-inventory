import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, within } from '@testing-library/react'
import i18n from './i18n'
import faviconFile from '../public/favicon.svg?raw'
import { ACCENTS, MIN_CONTRAST, applyAccent, contrast, onAccent, readableAccent, savedAccent } from './lib/theme'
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

describe('app icon', () => {
  it('is a white hat whatever the colour, and the colour never changes the icon links', () => {
    expect(faviconFile).toContain('stroke="#FFFFFF"')
    document.head.innerHTML = '<link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="manifest" href="/manifest.webmanifest">'
    applyAccent('#4da3ff')
    expect(document.head.querySelector('link[rel=icon]')).toHaveAttribute('href', '/favicon.svg')
    expect(document.head.querySelector('link[rel=manifest]')).toHaveAttribute('href', '/manifest.webmanifest')
  })
})

describe('Settings → Color', () => {
  it('changes the colour of the whole app at once and remembers it on this phone', async () => {
    renderApp(createFakeServices({ signedIn: true, household: true }).services, '/more')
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
    renderApp(createFakeServices({ signedIn: true, household: true }).services, '/more')
    fireEvent.change(await screen.findByLabelText('Choose any color'), { target: { value: '#102060' } })
    expect(screen.getByText(/made a little lighter/)).toBeInTheDocument()
    expect(localStorage.getItem('theme:accent')).toBe('#102060')
    expect(accentVar()).toBe(readableAccent('#102060'))
    expect(within(screen.getByRole('radiogroup', { name: 'Color' })).queryByRole('radio', { checked: true })).toBeNull()
  })

  it('is in French too', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    renderApp(createFakeServices({ signedIn: true, household: true }).services, '/more')
    const group = await screen.findByRole('radiogroup', { name: 'Couleur' })
    expect(within(group).getByRole('radio', { name: 'Turquoise' })).toBeInTheDocument()
  })
})
