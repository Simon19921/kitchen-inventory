import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { captureInviteFromUrl, getPendingInvite, savePendingInvite } from './lib/pendingInvite'
import i18n from './i18n'
import en from './i18n/locales/en.json'
import fr from './i18n/locales/fr-CA.json'
import { ServiceError } from './services/types'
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
  localStorage.clear()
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

  it('shows the three Home tiles, without Price Check (it is on the list)', async () => {
    renderApp(signedIn())
    await screen.findByRole('heading', { name: /^Welcome/ })
    const main = screen.getByRole('main')
    for (const name of ['Inventory', 'Recipes', 'Shopping List']) {
      expect(within(main).getByRole('link', { name })).toBeInTheDocument()
    }
    expect(within(main).queryByRole('link', { name: /price/i })).not.toBeInTheDocument()
  })

  it('navigates between tabs and shows empty states', async () => {
    renderApp(signedIn())
    fireEvent.click(await screen.findByRole('link', { name: 'List' }))
    expect(screen.getByRole('heading', { name: 'Shopping List' })).toBeInTheDocument()
    expect(await screen.findByText(en.empty.list)).toBeInTheDocument()
  })

  it('switches the whole UI to French', async () => {
    renderApp(signedIn(), '/more/look')
    fireEvent.click(within(await screen.findByRole('radiogroup', { name: 'Language' })).getByRole('radio', { name: 'Français' }))
    const nav = await screen.findByRole('navigation', { name: 'Navigation principale' })
    expect(within(nav).getAllByRole('link').map((l) => l.textContent)).toEqual(['Accueil', 'Recettes', 'Liste', 'Plus'])
    expect(document.documentElement.lang).toBe('fr-CA')
  })
})

describe('home: who is signed in', () => {
  it('shows my name and household, and opens More', async () => {
    renderApp(createFakeServices({ signedIn: true, household: true }).services)
    // The person button at the top of Home (2026-12-20), named for screen readers.
    const card = await screen.findByRole('link', { name: 'Signed in as sasha, Chez nous · 1 member' })
    expect(screen.getByRole('heading', { name: 'Welcome, sasha!' })).toBeInTheDocument()
    // No slogan under it (it stays on the sign-in page).
    expect(screen.queryByText('Keep track. Waste less. Cook better.')).not.toBeInTheDocument()
    fireEvent.click(card)
    expect(await screen.findByRole('heading', { level: 1, name: 'Household' })).toBeInTheDocument()
  })
})

describe('sign-in', () => {
  it('sends a code, rejects a wrong one, and accepts the right one', async () => {
    const { services, state, VALID_CODE } = createFakeServices()
    renderApp(services)

    fireEvent.change(await screen.findByLabelText('Email'), { target: { value: ' Sasha@Example.com ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send me a code' }))
    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeInTheDocument()
    expect(state.sentEmails).toEqual(['sasha@example.com'])

    const codeInput = screen.getByLabelText('6-digit code')
    fireEvent.change(codeInput, { target: { value: '000000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText(en.errors.invalid_code)).toBeInTheDocument()

    fireEvent.change(codeInput, { target: { value: VALID_CODE } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    // Signed in, no household yet: the first-run setup screen.
    expect(await screen.findByRole('heading', { name: 'Set up your household' })).toBeInTheDocument()
  })

  it('explains when the email cannot be sent, then lets you change the address', async () => {
    const fake = createFakeServices()
    renderApp(fake.services)
    fake.state.offline = true
    fireEvent.change(await screen.findByLabelText('Email'), { target: { value: 'me@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send me a code' }))
    expect(await screen.findByText(en.errors.network)).toBeInTheDocument()
    fake.state.offline = false
    fireEvent.click(screen.getByRole('button', { name: 'Send me a code' }))
    fireEvent.click(await screen.findByRole('button', { name: en.signIn.changeEmail }))
    expect(screen.getByLabelText('Email')).toBeInTheDocument()
    expect(fake.state.sentEmails).toEqual(['me@example.com'])
  })

  it('refuses an invalid email without calling the server', async () => {
    const { services, state } = createFakeServices()
    renderApp(services)
    fireEvent.change(await screen.findByLabelText('Email'), { target: { value: 'not-an-email' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send me a code' }))
    expect(await screen.findByText(en.errors.invalid_email)).toBeInTheDocument()
    expect(state.sentEmails).toEqual([])
  })
})

describe('household setup', () => {
  it('without an invitation, explains how to get one and offers no way to start a household', async () => {
    const { services, state } = createFakeServices({ signedIn: true })
    renderApp(services)
    expect(await screen.findByRole('heading', { name: 'You need an invitation' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Create household' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Join household' })).not.toBeInTheDocument()
    expect(state.mine).toBeNull()
  })

  it('a "Share the app" code starts a household, saving both names', async () => {
    const { services, state } = createFakeServices({ signedIn: true })
    renderApp(services)
    fireEvent.change(await screen.findByLabelText('Your name'), { target: { value: 'Sasha' } })
    fireEvent.change(screen.getByLabelText('Invitation code'), { target: { value: 'home-2345' } })
    fireEvent.change(await screen.findByLabelText('Household name'), { target: { value: 'Chez Sasha' } })
    expect(screen.queryByRole('heading', { name: 'You need an invitation' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Create household' }))
    expect(await screen.findByRole('navigation', { name: 'Main navigation' })).toBeInTheDocument()
    expect(state.displayName).toBe('Sasha')
    expect(state.mine?.household.name).toBe('Chez Sasha')
  })

  it('explains a bad code, then joins with a household invite', async () => {
    const { services } = createFakeServices({ signedIn: true })
    renderApp(services)
    const code = await screen.findByLabelText('Invitation code')
    fireEvent.change(code, { target: { value: 'zzzz-zzzz' } })
    expect(await screen.findByText(en.errors.invalid_invite)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Join household' })).not.toBeInTheDocument()

    fireEvent.change(code, { target: { value: 'abcd-efgh' } })
    expect(await screen.findByText(en.setup.joinHint)).toBeInTheDocument()
    expect(screen.queryByLabelText('Household name')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Join household' }))
    expect(await screen.findByRole('navigation', { name: 'Main navigation' })).toBeInTheDocument()
  })

  it('checks a code again after a lost connection', async () => {
    const fake = createFakeServices({ signedIn: true })
    renderApp(fake.services)
    const field = await screen.findByLabelText('Invitation code')
    fake.state.offline = true
    fireEvent.change(field, { target: { value: 'HOME-2345' } })
    expect(await screen.findByText(en.errors.network)).toBeInTheDocument()
    fake.state.offline = false
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('button', { name: 'Create household' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
  })

  it('a code used up meanwhile is explained when creating', async () => {
    const fake = createFakeServices({ signedIn: true })
    renderApp(fake.services)
    fireEvent.change(await screen.findByLabelText('Invitation code'), { target: { value: 'HOME-2345' } })
    const create = await screen.findByRole('button', { name: 'Create household' })
    fake.state.appCode = 'OTHER234' // someone else used it in between
    fireEvent.click(create)
    expect(await screen.findByText(en.errors.invalid_invite)).toBeInTheDocument()
    expect(fake.state.mine).toBeNull()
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
    const fake = createFakeServices({ signedIn: true, household: true })
    renderApp(fake.services, '/more/household')
    expect(await screen.findByRole('heading', { name: 'Chez nous' })).toBeInTheDocument()
    expect(screen.getByText('1 member')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Create an invite' }))
    expect(await screen.findByText('WXYZ-2345')).toBeInTheDocument()

    const shared: ShareData[] = []
    Object.defineProperty(navigator, 'share', { configurable: true, value: async (d: ShareData) => void shared.push(d) })
    fireEvent.click(screen.getByRole('button', { name: 'Share the invite' }))
    await waitFor(() => expect(shared).toHaveLength(1))
    expect(shared[0].text).toContain('http://localhost:3000/join/WXYZ2345')
    expect(shared[0].text).toContain('Chez nous')
    expect(shared[0].text).toContain('WXYZ-2345')

    // Share the app: each share carries a fresh one-time code to start a household.
    fireEvent.click(screen.getByRole('button', { name: 'Share the app' }))
    await waitFor(() => expect(shared).toHaveLength(2))
    expect(shared[1].text).toContain('http://localhost:3000/join/SHARE234')
    expect(shared[1].text).toContain('SHAR-E234')
    expect(shared[1].text).toContain('Create household')
    expect(fake.state.appInvites).toBe(1)
    Reflect.deleteProperty(navigator, 'share')
  })

  it('Share the app deletes the code when the share sheet is closed', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async () => {
        throw new DOMException('Share canceled', 'AbortError')
      },
    })
    renderApp(fake.services, '/more/household')
    fireEvent.click(await screen.findByRole('button', { name: 'Share the app' }))
    await waitFor(() => expect(fake.state.revokedInvites).toEqual(['SHARE234']))
    expect(fake.state.appInvites).toBe(0)
    expect(screen.queryByRole('alert')).toBeNull()
    Reflect.deleteProperty(navigator, 'share')
  })

  it('Share the app copies the text when the share sheet is refused, and says so when nothing works', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    const copied: string[] = []
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async () => {
        throw new DOMException('No user gesture', 'NotAllowedError')
      },
    })
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t: string) => void copied.push(t) } })
    renderApp(fake.services, '/more/household')
    fireEvent.click(await screen.findByRole('button', { name: 'Share the app' }))
    await waitFor(() => expect(copied).toHaveLength(1))
    expect(copied[0]).toContain('SHAR-E234')
    expect(fake.state.revokedInvites).toEqual([])

    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => Promise.reject(new Error('denied')) } })
    fireEvent.click(screen.getByRole('button', { name: /Copied|Share the app/ }))
    expect(await screen.findByText(en.shareApp.failed)).toBeInTheDocument()
    expect(fake.state.revokedInvites).toEqual(['SHARE234'])
    Reflect.deleteProperty(navigator, 'share')
    Reflect.deleteProperty(navigator, 'clipboard')
  })

  it('Share the app explains when too many invitations are waiting', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.appInviteError = new ServiceError('too_many_invites')
    renderApp(fake.services, '/more/household')
    fireEvent.click(await screen.findByRole('button', { name: 'Share the app' }))
    expect(await screen.findByText(en.errors.too_many_invites)).toBeInTheDocument()
  })

  it('signs out back to the sign-in screen', async () => {
    const { services } = createFakeServices({ signedIn: true, household: true })
    renderApp(services, '/more/account')
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }))
    expect(await screen.findByRole('button', { name: 'Send me a code' })).toBeInTheDocument()
  })
})

describe('invite links', () => {
  function fakeLocation(pathname: string) {
    const calls: string[] = []
    const history = { replaceState: (_s: unknown, _t: string, url: string) => calls.push(url) } as unknown as History
    return { loc: { pathname } as Location, history, calls }
  }

  it('picks up the code from /join/CODE, normalizes it and cleans the address', () => {
    const { loc, history, calls } = fakeLocation('/join/abcd-efgh')
    expect(captureInviteFromUrl(loc, history)).toBe('ABCDEFGH')
    expect(getPendingInvite()).toBe('ABCDEFGH')
    expect(calls).toEqual(['/'])
  })

  it('treats /join without a code (old Share the app links) as a plain start', () => {
    const { loc, history, calls } = fakeLocation('/join')
    expect(captureInviteFromUrl(loc, history)).toBeNull()
    expect(getPendingInvite()).toBeNull()
    expect(calls).toEqual(['/'])
  })

  it('ignores other paths and malformed codes', () => {
    expect(captureInviteFromUrl(fakeLocation('/recipes').loc, fakeLocation('/').history)).toBeNull()
    expect(captureInviteFromUrl(fakeLocation('/join/short').loc, fakeLocation('/').history)).toBeNull()
    expect(getPendingInvite()).toBeNull()
  })

  it('guides an invited person from sign-in to joining, then forgets the code', async () => {
    savePendingInvite('ABCDEFGH')
    const { services, VALID_CODE } = createFakeServices()
    renderApp(services)
    expect(await screen.findByRole('heading', { name: 'You have an invitation' })).toBeInTheDocument()
    expect(screen.getByText('ABCD-EFGH')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Install the app' })).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'partner@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send me a code' }))
    fireEvent.change(await screen.findByLabelText('6-digit code'), { target: { value: VALID_CODE } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByLabelText('Invitation code')).toHaveValue('ABCDEFGH')
    fireEvent.click(await screen.findByRole('button', { name: 'Join household' }))
    expect(await screen.findByRole('navigation', { name: 'Main navigation' })).toBeInTheDocument()
    expect(getPendingInvite()).toBeNull()
  })
})

describe('install guide', () => {
  it('shows on Home in a browser tab and can be dismissed', async () => {
    renderApp(createFakeServices({ signedIn: true, household: true }).services)
    expect(await screen.findByRole('heading', { name: 'Install the app' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(screen.queryByRole('heading', { name: 'Install the app' })).not.toBeInTheDocument()
    expect(localStorage.getItem('installGuideDismissed')).toBe('1')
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
