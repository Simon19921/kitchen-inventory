import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, within } from '@testing-library/react'
import i18n from './i18n'
import en from './i18n/locales/en.json'
import fr from './i18n/locales/fr-CA.json'
import { createFakeServices } from './test/fakeServices'
import { renderApp } from './test/render'

/** Translation keys, with plural suffixes folded (French has an extra "many" form). */
function keys(obj: object, prefix = ''): string[] {
  const out = Object.entries(obj).flatMap(([k, v]) =>
    typeof v === 'object' && v !== null ? keys(v, `${prefix}${k}.`) : [`${prefix}${k.replace(/_(zero|one|two|few|many|other)$/, '')}`],
  )
  return [...new Set(out)].sort()
}

beforeEach(async () => {
  await act(() => i18n.changeLanguage('en'))
})

describe('app shell (signed in, with a household)', () => {
  const signedIn = () => createFakeServices({ signedIn: true, household: true }).services

  it('shows the four bottom tabs from the mockup', async () => {
    renderApp(signedIn())
    const nav = await screen.findByRole('navigation', { name: 'Main navigation' })
    const links = within(nav).getAllByRole('link')
    expect(links.map((l) => l.textContent)).toEqual(['Home', 'Recipes', 'List', 'More'])
    expect(links[0]).toHaveAttribute('aria-current', 'page')
  })

  it('shows the four Home tiles', async () => {
    renderApp(signedIn())
    const main = await screen.findByRole('main')
    for (const name of ['Inventory', 'Recipes', 'Shopping List', 'Price Check']) {
      expect(within(main).getByRole('link', { name: new RegExp(`^${name}`) })).toBeInTheDocument()
    }
  })

  it('navigates between tabs and shows empty states', async () => {
    renderApp(signedIn())
    fireEvent.click(await screen.findByRole('link', { name: 'List' }))
    expect(screen.getByRole('heading', { name: 'Shopping List' })).toBeInTheDocument()
    expect(screen.getByText(en.empty.list)).toBeInTheDocument()
  })

  it('switches the whole UI to French', async () => {
    renderApp(signedIn(), '/more')
    fireEvent.click(await screen.findByRole('radio', { name: 'Français' }))
    const nav = screen.getByRole('navigation', { name: 'Navigation principale' })
    expect(within(nav).getAllByRole('link').map((l) => l.textContent)).toEqual(['Accueil', 'Recettes', 'Liste', 'Plus'])
    expect(document.documentElement.lang).toBe('fr-CA')
  })
})

describe('sign-in', () => {
  it('sends a code, rejects a wrong one, and accepts the right one', async () => {
    const { services, state, VALID_CODE } = createFakeServices()
    renderApp(services)

    fireEvent.change(await screen.findByLabelText('Email'), { target: { value: ' Sasha@Example.com ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send me a sign-in email' }))
    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeInTheDocument()
    expect(state.sentEmails).toEqual(['sasha@example.com'])

    const codeInput = screen.getByLabelText('Code from the email (if there is one)')
    fireEvent.change(codeInput, { target: { value: '000000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText(en.errors.invalid_code)).toBeInTheDocument()

    fireEvent.change(codeInput, { target: { value: VALID_CODE } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    // Signed in, no household yet: the first-run setup screen.
    expect(await screen.findByRole('heading', { name: 'Set up your household' })).toBeInTheDocument()
  })

  it('refuses an invalid email without calling the server', async () => {
    const { services, state } = createFakeServices()
    renderApp(services)
    fireEvent.change(await screen.findByLabelText('Email'), { target: { value: 'not-an-email' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send me a sign-in email' }))
    expect(await screen.findByText(en.errors.invalid_email)).toBeInTheDocument()
    expect(state.sentEmails).toEqual([])
  })
})

describe('household setup', () => {
  it('creates a household, saves the name, and opens the app', async () => {
    const { services, state } = createFakeServices({ signedIn: true })
    renderApp(services)
    const name = await screen.findByLabelText('Your name')
    fireEvent.change(name, { target: { value: 'Sasha' } })
    fireEvent.change(screen.getByLabelText('Household name'), { target: { value: 'Chez Sasha' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create household' }))
    expect(await screen.findByRole('navigation', { name: 'Main navigation' })).toBeInTheDocument()
    expect(state.displayName).toBe('Sasha')
    expect(state.mine?.household.name).toBe('Chez Sasha')
  })

  it('explains a bad invite code, then joins with a good one', async () => {
    const { services } = createFakeServices({ signedIn: true })
    renderApp(services)
    const code = await screen.findByLabelText('Invite code')
    fireEvent.change(code, { target: { value: 'zzzz-zzzz' } })
    fireEvent.click(screen.getByRole('button', { name: 'Join household' }))
    expect(await screen.findByText(en.errors.invalid_invite)).toBeInTheDocument()

    fireEvent.change(code, { target: { value: 'abcd-efgh' } })
    fireEvent.click(screen.getByRole('button', { name: 'Join household' }))
    expect(await screen.findByRole('navigation', { name: 'Main navigation' })).toBeInTheDocument()
  })

  it('shows an error with retry (never the setup screen) when the household cannot load', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, failHouseholdLoad: true })
    renderApp(fake.services)
    expect(await screen.findByRole('heading', { name: en.household.loadErrorTitle })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Set up your household' })).not.toBeInTheDocument()
    fake.state.failHouseholdLoad = false
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('navigation', { name: 'Main navigation' })).toBeInTheDocument()
  })
})

describe('More: household and invite', () => {
  it('shows members and creates a shareable invite code', async () => {
    const { services } = createFakeServices({ signedIn: true, household: true })
    renderApp(services, '/more')
    expect(await screen.findByRole('heading', { name: 'Chez nous' })).toBeInTheDocument()
    expect(screen.getByText('1 member')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Create an invite code' }))
    expect(await screen.findByText('WXYZ-2345')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Share the code' })).toBeInTheDocument()
  })

  it('signs out back to the sign-in screen', async () => {
    const { services } = createFakeServices({ signedIn: true, household: true })
    renderApp(services, '/more')
    const account = (await screen.findByRole('heading', { name: 'Account' })).parentElement!
    fireEvent.click(within(account).getByRole('button', { name: 'Sign out' }))
    expect(await screen.findByRole('button', { name: 'Send me a sign-in email' })).toBeInTheDocument()
  })
})

describe('configuration', () => {
  it('says so when the app was built without server settings', () => {
    renderApp(null)
    expect(screen.getByRole('heading', { name: en.config.missingTitle })).toBeInTheDocument()
  })
})

describe('translations', () => {
  it('French has exactly the same keys as English', () => {
    expect(keys(fr)).toEqual(keys(en))
  })
})
