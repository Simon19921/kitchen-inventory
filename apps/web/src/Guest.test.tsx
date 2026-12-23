import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, within } from '@testing-library/react'
import { getPendingInvite, savePendingInvite } from './lib/pendingInvite'
import i18n from './i18n'
import en from './i18n/locales/en.json'
import fr from './i18n/locales/fr-CA.json'
import { ServiceError } from './services/types'
import { createFakeServices } from './test/fakeServices'
import { renderApp } from './test/render'

/** French text with its non-breaking spaces as the page text reads to Testing Library. */
const plain = (s: string) => s.replace(/\s+/g, ' ')

/** Pretends the app runs from its Home Screen icon (installed), not a browser tab. */
function runInstalled() {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(display-mode: standalone)', media: query }))
}

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})
afterEach(() => vi.unstubAllGlobals())

describe('sign in with an invitation code alone', () => {
  it('a typed code signs in as a guest, then the name is required to join', async () => {
    const { services, state } = createFakeServices()
    renderApp(services)
    expect(await screen.findByRole('heading', { name: en.signIn.codeTitle })).toBeInTheDocument()
    // People with an account still sign in by email.
    expect(screen.getByRole('heading', { name: en.signIn.title })).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Invitation code'), { target: { value: 'abcd-efgh' } })
    fireEvent.click(screen.getByRole('button', { name: en.signIn.codeContinue }))

    const code = await screen.findByLabelText('Invitation code')
    expect(code).toHaveValue('ABCDEFGH')
    // A guest's name starts empty (never "Me"), and joining waits for it.
    const name = screen.getByLabelText('Your name')
    expect(name).toHaveValue('')
    const join = await screen.findByRole('button', { name: 'Join household' })
    expect(join).toBeDisabled()
    fireEvent.change(name, { target: { value: 'Jordan' } })
    expect(join).toBeEnabled()
    fireEvent.click(join)

    expect(await screen.findByRole('navigation', { name: 'Main navigation' })).toBeInTheDocument()
    expect(state.session).toMatchObject({ anonymous: true })
    expect(state.displayName).toBe('Jordan')
    expect(state.mine?.members.length).toBeGreaterThan(0)
    expect(state.sentEmails).toEqual([])
    expect(getPendingInvite()).toBeNull()
  })

  it('checks the code format before signing in', async () => {
    const { services, state } = createFakeServices()
    renderApp(services)
    fireEvent.change(await screen.findByLabelText('Invitation code'), { target: { value: 'abc' } })
    fireEvent.click(screen.getByRole('button', { name: en.signIn.codeContinue }))
    expect(await screen.findByText(en.signIn.codeFormat)).toBeInTheDocument()
    expect(state.session).toBeNull()
  })

  it('explains when signing in fails (no connection)', async () => {
    const fake = createFakeServices()
    fake.state.offline = true
    renderApp(fake.services)
    fireEvent.change(await screen.findByLabelText('Invitation code'), { target: { value: 'ABCDEFGH' } })
    fireEvent.click(screen.getByRole('button', { name: en.signIn.codeContinue }))
    expect(await screen.findByText(en.errors.network)).toBeInTheDocument()
    expect(fake.state.session).toBeNull()
  })

  it('from an invite link in a browser tab: install first, or continue here', async () => {
    savePendingInvite('ABCDEFGH')
    const { services, state } = createFakeServices()
    renderApp(services)
    const card = (await screen.findByRole('heading', { name: en.inviteLink.title })).parentElement!
    expect(within(card).getByText(en.inviteLink.installFirst)).toBeInTheDocument()
    expect(within(card).getByRole('heading', { name: 'Install the app' })).toBeInTheDocument()
    expect(within(card).getByText('ABCD-EFGH')).toHaveClass('whitespace-nowrap')
    // No typed-code form: the link already brought the code.
    expect(screen.queryByRole('heading', { name: en.signIn.codeTitle })).not.toBeInTheDocument()

    fireEvent.click(within(card).getByRole('button', { name: en.inviteLink.continueHere }))
    expect(await screen.findByLabelText('Invitation code')).toHaveValue('ABCDEFGH')
    expect(state.session).toMatchObject({ anonymous: true })
  })

  it('from an invite link in the installed app: one tap to continue', async () => {
    runInstalled()
    savePendingInvite('ABCDEFGH')
    const { services } = createFakeServices()
    renderApp(services)
    const card = (await screen.findByRole('heading', { name: en.inviteLink.title })).parentElement!
    expect(within(card).getByText(en.inviteLink.body)).toBeInTheDocument()
    expect(within(card).queryByRole('heading', { name: 'Install the app' })).not.toBeInTheDocument()
    fireEvent.click(within(card).getByRole('button', { name: en.inviteLink.continue }))
    expect(await screen.findByLabelText('Invitation code')).toHaveValue('ABCDEFGH')
  })

  it('works in French', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    const { services } = createFakeServices()
    renderApp(services)
    expect(await screen.findByRole('heading', { name: fr.signIn.codeTitle })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(fr.setup.inviteCode), { target: { value: 'x' } })
    fireEvent.click(screen.getByRole('button', { name: fr.signIn.codeContinue }))
    expect(await screen.findByText(plain(fr.signIn.codeFormat))).toBeInTheDocument()
  })
})

describe('More → Account for a guest', () => {
  const guest = () => createFakeServices({ signedIn: true, guest: true, household: true })
  const accountCard = async () => {
    await screen.findByRole('button', { name: 'Sign out' })
    return screen.getByRole('main')
  }
  const own = (name: string) => en.account.guestOwnerSignOutWarning_one.replace('{{names}}', `“${name}”`)
  const openWarning = async () => {
    const account = await accountCard()
    fireEvent.click(within(account).getByRole('button', { name: 'Sign out' }))
    return within(account).getByRole('alertdialog')
  }

  it('adds an optional email with a code, then shows it like any account', async () => {
    const fake = guest()
    renderApp(fake.services, '/more/account')
    const account = await accountCard()
    expect(within(account).getByText(en.account.guest)).toBeInTheDocument()

    fireEvent.change(within(account).getByLabelText('Email'), { target: { value: ' Jordan@Example.com ' } })
    fireEvent.click(within(account).getByRole('button', { name: en.signIn.sendCode }))
    expect(await within(account).findByRole('heading', { name: en.signIn.checkEmailTitle })).toBeInTheDocument()
    expect(fake.state.sentEmails).toEqual(['jordan@example.com'])

    const code = within(account).getByLabelText('6-digit code')
    fireEvent.change(code, { target: { value: '000000' } })
    fireEvent.click(within(account).getByRole('button', { name: en.account.addEmailConfirm }))
    expect(await within(account).findByText(en.errors.invalid_code)).toBeInTheDocument()

    fireEvent.change(code, { target: { value: fake.VALID_CODE } })
    fireEvent.click(within(account).getByRole('button', { name: en.account.addEmailConfirm }))
    expect(await screen.findByText('Signed in as jordan@example.com')).toBeInTheDocument()
    expect(fake.state.session).toMatchObject({ anonymous: false, email: 'jordan@example.com' })
  })

  it('explains an email that already has an account', async () => {
    const fake = guest()
    fake.state.takenEmails.push('sasha@example.com')
    renderApp(fake.services, '/more/account')
    const account = await accountCard()
    fireEvent.change(within(account).getByLabelText('Email'), { target: { value: 'sasha@example.com' } })
    fireEvent.click(within(account).getByRole('button', { name: en.signIn.sendCode }))
    expect(await within(account).findByText(en.errors.email_taken)).toBeInTheDocument()
    expect(fake.state.sentEmails).toEqual([])
  })

  it('warns before signing out a guest, and Cancel keeps the account', async () => {
    const fake = guest()
    renderApp(fake.services, '/more/account')
    const account = await accountCard()
    fireEvent.click(within(account).getByRole('button', { name: 'Sign out' }))
    const dialog = within(account).getByRole('alertdialog')
    expect(within(dialog).getByText(own('Chez nous'))).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: en.common.cancel }))
    expect(fake.state.session).not.toBeNull()

    fireEvent.click(within(account).getByRole('button', { name: 'Sign out' }))
    fireEvent.click(within(account).getByRole('button', { name: en.account.signOutAnyway }))
    expect(await screen.findByRole('heading', { name: en.signIn.codeTitle })).toBeInTheDocument()
    expect(fake.state.session).toBeNull()
  })


  it('tells a guest who owns the household what signing out leaves behind, in French too', async () => {
    const fake = guest()
    renderApp(fake.services, '/more/account')
    const dialog = await openWarning()
    expect(within(dialog).getByText(own('Chez nous'))).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: en.account.signOutAnyway })).toBeEnabled()
    await act(() => i18n.changeLanguage('fr-CA'))
    expect(dialog).toHaveTextContent('Vous êtes propriétaire de « Chez nous »')
  })

  it('a guest who owns nothing gets the usual warning', async () => {
    const fake = createFakeServices({ signedIn: true, guest: true, household: true, myRole: 'manager' })
    renderApp(fake.services, '/more/account')
    expect(within(await openWarning()).getByText(en.account.guestSignOutWarning)).toBeInTheDocument()
  })

  it('names every household the guest owns, not only the open one', async () => {
    const fake = createFakeServices({ signedIn: true, guest: true, household: true, myRole: 'member' })
    const me = { userId: 'u1', displayName: 'Jo', role: 'owner' as const }
    const home = (id: string, name: string) => ({ household: { id, name, dietaryPreference: null, language: 'fr-CA' as const }, members: [me] })
    fake.state.others = [home('h2', 'Chalet')]
    const first = renderApp(fake.services, '/more/account')
    expect(within(await openWarning()).getByText(own('Chalet'))).toBeInTheDocument()
    first.unmount()
    localStorage.clear()
    fake.state.others = [home('h2', 'Chalet'), home('h3', 'Bureau')]
    renderApp(fake.services, '/more/account')
    const many = en.account.guestOwnerSignOutWarning_other.replace('{{names}}', '“Chalet” and “Bureau”')
    expect(within(await openWarning()).getByText(many)).toBeInTheDocument()
  })

  it('names the households with commas on a very old browser, which cannot write a list', async () => {
    const real = Intl.ListFormat
    Reflect.deleteProperty(Intl, 'ListFormat')
    try {
      const fake = createFakeServices({ signedIn: true, guest: true, household: true, myRole: 'member' })
      const members = [{ userId: 'u1', displayName: 'Jo', role: 'owner' as const }]
      fake.state.others = ['Chalet', 'Bureau'].map((name) => ({ household: { id: name, name, dietaryPreference: null, language: 'fr-CA' as const }, members }))
      renderApp(fake.services, '/more/account')
      const many = en.account.guestOwnerSignOutWarning_other.replace('{{names}}', '“Chalet”, “Bureau”')
      expect(within(await openWarning()).getByText(many)).toBeInTheDocument()
    } finally {
      Object.defineProperty(Intl, 'ListFormat', { value: real, configurable: true, writable: true })
    }
  })

  it('on the first screen, with no household yet, asks a guest before signing out', async () => {
    const fake = createFakeServices({ signedIn: true, guest: true })
    renderApp(fake.services)
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }))
    const dialog = screen.getByRole('alertdialog')
    expect(within(dialog).getByText(en.account.guestSetupSignOutWarning)).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: en.common.cancel }))
    expect(fake.state.session).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    fireEvent.click(screen.getByRole('button', { name: en.account.signOutAnyway }))
    expect(await screen.findByRole('heading', { name: en.signIn.codeTitle })).toBeInTheDocument()
  })

  it('an email account signs out without the warning', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    renderApp(fake.services, '/more/account')
    const account = await accountCard()
    expect(within(account).queryByLabelText('Email')).not.toBeInTheDocument()
    fireEvent.click(within(account).getByRole('button', { name: 'Sign out' }))
    expect(await screen.findByRole('heading', { name: en.signIn.codeTitle })).toBeInTheDocument()
  })
})

describe('error text', () => {
  it('has a message for every new error code', () => {
    const e = new ServiceError('email_taken')
    expect(en.errors[e.code as keyof typeof en.errors]).toBeTruthy()
    expect(fr.errors[e.code as keyof typeof fr.errors]).toBeTruthy()
  })
})
