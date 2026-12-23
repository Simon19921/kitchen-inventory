import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, within } from '@testing-library/react'
import i18n from './i18n'
import { createFakeServices } from './test/fakeServices'
import { renderApp } from './test/render'

beforeEach(async () => {
  localStorage.clear()
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true })
  await act(() => i18n.changeLanguage('en'))
})

describe('Settings menu (More)', () => {
  it('lists the sections in three groups, each saying what is set now', async () => {
    renderApp(createFakeServices({ signedIn: true, household: true }).services, '/more')
    const shared = await screen.findByRole('navigation', { name: 'Shared with your household' })
    expect(within(shared).getAllByRole('link').map((l) => l.querySelector('.font-medium')?.textContent)).toEqual(['Household', 'Food and recipes', 'Stores'])
    expect(within(shared).getByRole('link', { name: /^Household Chez nous · 1 member$/ })).toBeInTheDocument()
    const yours = screen.getByRole('navigation', { name: 'Just for you' })
    expect(within(yours).getByRole('link', { name: /Language, color and units English · Orange · Metric/ })).toBeInTheDocument()
    const you = screen.getByRole('navigation', { name: 'You and your data' })
    expect(within(you).getAllByRole('link').map((l) => l.querySelector('.font-medium')?.textContent)).toEqual(['Help and feedback', 'Privacy and your data', 'Account'])
  })

  it('a long summary wraps instead of being cut', async () => {
    renderApp(createFakeServices({ signedIn: true, household: true }).services, '/more')
    const summary = await screen.findByText('Chez nous · 1 member')
    expect(summary).not.toHaveClass('truncate')
    expect(summary).toHaveClass('break-words')
  })

  it('opens a section on its own page; the back arrow returns to the menu', async () => {
    renderApp(createFakeServices({ signedIn: true, household: true }).services, '/more')
    fireEvent.click(await screen.findByRole('link', { name: /Language, color and units/ }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Language, color and units' })).toBeInTheDocument()
    expect(screen.getByRole('radiogroup', { name: 'Color' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument()
  })

  it('a section opened from a link still goes back to the menu', async () => {
    renderApp(createFakeServices({ signedIn: true, household: true }).services, '/more/stores')
    expect(await screen.findByRole('heading', { level: 1, name: 'Stores' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument()
  })

  it('an unknown section opens the menu', async () => {
    renderApp(createFakeServices({ signedIn: true, household: true }).services, '/more/nothing-here')
    expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument()
  })

  it('reads in French', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    renderApp(createFakeServices({ signedIn: true, household: true }).services, '/more')
    expect(await screen.findByRole('navigation', { name: 'Partagé avec votre foyer' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Aliments et recettes Noms des aliments\u00a0: Français/ })).toBeInTheDocument()
  })
})
