import { describe, expect, it, beforeEach } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import i18n from './i18n'
import { App } from './App'
import en from './i18n/locales/en.json'
import fr from './i18n/locales/fr-CA.json'

function renderAt(path = '/') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
}

function keys(obj: object, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    typeof v === 'object' && v !== null ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`],
  )
}

describe('app shell', () => {
  beforeEach(async () => {
    await act(() => i18n.changeLanguage('en'))
  })

  it('shows the four bottom tabs from the mockup', () => {
    renderAt()
    const nav = screen.getByRole('navigation', { name: 'Main navigation' })
    const links = within(nav).getAllByRole('link')
    expect(links.map((l) => l.textContent)).toEqual(['Home', 'Recipes', 'List', 'More'])
    expect(links[0]).toHaveAttribute('aria-current', 'page')
  })

  it('shows the four Home tiles', () => {
    renderAt()
    const main = screen.getByRole('main')
    for (const name of ['Inventory', 'Recipes', 'Shopping List', 'Price Check']) {
      expect(within(main).getByRole('link', { name: new RegExp(`^${name}`) })).toBeInTheDocument()
    }
  })

  it('navigates between tabs and shows empty states', () => {
    renderAt()
    fireEvent.click(screen.getByRole('link', { name: 'List' }))
    expect(screen.getByRole('heading', { name: 'Shopping List' })).toBeInTheDocument()
    expect(screen.getByText(en.empty.list)).toBeInTheDocument()
  })

  it('switches the whole UI to French', () => {
    renderAt('/more')
    fireEvent.click(screen.getByRole('radio', { name: 'Français' }))
    const nav = screen.getByRole('navigation', { name: 'Navigation principale' })
    expect(within(nav).getAllByRole('link').map((l) => l.textContent)).toEqual(['Accueil', 'Recettes', 'Liste', 'Plus'])
    expect(document.documentElement.lang).toBe('fr-CA')
  })
})

describe('translations', () => {
  it('French has exactly the same keys as English', () => {
    expect(keys(fr).sort()).toEqual(keys(en).sort())
  })
})
