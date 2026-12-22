import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import en from './i18n/locales/en.json'
import fr from './i18n/locales/fr-CA.json'
import { MAX_FEEDBACK } from './services/types'
import { createFakeServices } from './test/fakeServices'
import { renderApp } from './test/render'

/** French text as the page text reads to Testing Library (non-breaking spaces become spaces). */
const plain = (s: string) => s.replace(/\s+/g, ' ')

function setOnline(value: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => value })
}

beforeEach(async () => {
  localStorage.clear()
  setOnline(true)
  await act(() => i18n.changeLanguage('en'))
})
afterEach(() => setOnline(true))

const open = (opts: Parameters<typeof createFakeServices>[0] = { signedIn: true, household: true }) => {
  const fake = createFakeServices(opts)
  renderApp(fake.services, '/more/help')
  return fake
}
const box = () => screen.findByRole('textbox', { name: 'Your message' })
const type = async (text: string) => fireEvent.change(await box(), { target: { value: text } })
const sendButton = () => screen.getByRole('button', { name: 'Send' })

describe('Help and feedback', () => {
  it('has a row in the last group of the More menu that leads to it', async () => {
    renderApp(createFakeServices({ signedIn: true, household: true }).services, '/more')
    const group = await screen.findByRole('navigation', { name: 'You and your data' })
    expect(within(group).getAllByRole('link')[0]).toHaveTextContent('Help and feedback')
    fireEvent.click(within(group).getByRole('link', { name: /Help and feedback/ }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Help and feedback' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Common questions' })).toBeInTheDocument()
  })

  it('shows 8 questions that open on a tap, naming buttons as they are in the app', async () => {
    open()
    await screen.findByRole('heading', { name: 'Common questions' })
    const details = Array.from(document.querySelectorAll('details'))
    expect(details).toHaveLength(8)
    expect(details.every((d) => !d.open)).toBe(true)
    const invite = screen.getByText('How do I invite someone to my household?')
    fireEvent.click(invite)
    expect(invite.closest('details')).toHaveAttribute('open')
    expect(invite.closest('details')).toHaveTextContent(`“${en.household.createCode}”`)
    expect(invite.closest('details')).toHaveTextContent(`“${en.household.share}”`)
    expect(invite.closest('details')).not.toHaveTextContent('{{')
  })

  it('sends each kind with the details, then thanks, clears the form and can send another', async () => {
    const fake = open()
    for (const [label, kind] of [['A problem', 'problem'], ['An idea', 'idea'], ['Something else', 'other']] as const) {
      fireEvent.click(await screen.findByRole('radio', { name: label }))
      await type(`  About ${kind}  `)
      fireEvent.click(sendButton())
      const thanks = await screen.findByRole('status')
      expect(thanks).toHaveTextContent('Thank you! Your message was sent.')
      expect(fake.state.feedback.at(-1)).toMatchObject({ kind, message: `About ${kind}`, language: 'en', reply: false })
      expect(fake.state.feedback.at(-1)?.details).toMatch(/^Version .* App: .* Recent error codes: /)
      expect(await box()).toHaveValue('')
      expect(sendButton()).toBeDisabled()
    }
    expect(fake.state.feedback).toHaveLength(3)
  })

  it('shows the details to be sent and leaves them out when unticked', async () => {
    const fake = open()
    await box()
    const details = screen.getByRole('checkbox', { name: /Include technical details/ })
    expect(details).toBeChecked()
    expect(screen.getByText(/^Version .* App: .* Recent error codes: /)).toBeInTheDocument()
    fireEvent.click(details)
    expect(screen.queryByText(/^Version .* App: /)).not.toBeInTheDocument()
    await type('Hello')
    fireEvent.click(sendButton())
    await screen.findByRole('status')
    expect(fake.state.feedback[0].details).toBeNull()
  })

  it('offers the email box (unticked) with the address, and sends reply only when ticked', async () => {
    const fake = open()
    const reply = await screen.findByRole('checkbox', { name: /You may answer me by email/ })
    expect(reply).not.toBeChecked()
    expect(screen.getByText('Your address: sasha@example.com')).toBeInTheDocument()
    await type('One')
    fireEvent.click(sendButton())
    await screen.findByRole('status')
    fireEvent.click(reply)
    await type('Two')
    fireEvent.click(sendButton())
    await waitFor(() => expect(fake.state.feedback).toHaveLength(2))
    expect(fake.state.feedback.map((f) => f.reply)).toEqual([false, true])
  })

  it('hides the email box for a guest, who can still send', async () => {
    const fake = open({ signedIn: true, household: true, guest: true })
    await box()
    expect(screen.queryByRole('checkbox', { name: /You may answer me by email/ })).not.toBeInTheDocument()
    await type('From a guest')
    fireEvent.click(sendButton())
    await screen.findByRole('status')
    expect(fake.state.feedback[0].reply).toBe(false)
  })

  it('cannot be sent blank, or offline (and says why)', async () => {
    const fake = open()
    await box()
    expect(sendButton()).toBeDisabled()
    await type('   ')
    expect(sendButton()).toBeDisabled()
    await type('A real message')
    expect(sendButton()).toBeEnabled()
    act(() => {
      setOnline(false)
      window.dispatchEvent(new Event('offline'))
    })
    expect(sendButton()).toBeDisabled()
    expect(screen.getByText(en.help.offline)).toBeInTheDocument()
    expect(await box()).toHaveValue('A real message')
    expect(fake.state.feedback).toHaveLength(0)
  })

  it('counts what is left near the limit and stops at the limit', async () => {
    open()
    const field = await box()
    expect(field).toHaveAttribute('maxLength', String(MAX_FEEDBACK))
    expect(screen.queryByText(/characters left/)).not.toBeInTheDocument()
    await type('x'.repeat(MAX_FEEDBACK - 150))
    expect(screen.getByText('150 characters left')).toBeInTheDocument()
    await type('x'.repeat(MAX_FEEDBACK - 1))
    expect(screen.getByText('1 character left')).toBeInTheDocument()
  })

  it('keeps the text and says why after the 6th message in a day', async () => {
    const fake = open()
    fake.state.feedback.push(...Array.from({ length: 5 }, () => ({ kind: 'idea' as const, message: 'old', language: 'en' as const, reply: false, details: null })))
    await type('My sixth')
    fireEvent.click(sendButton())
    expect(await screen.findByRole('alert')).toHaveTextContent(en.errors.feedback_limit)
    expect(await box()).toHaveValue('My sixth')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('keeps the text when the send fails for another reason', async () => {
    const fake = open()
    await box()
    fake.state.offline = true
    await type('Keep me')
    fireEvent.click(sendButton())
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(await box()).toHaveValue('Keep me')
  })

  it('renders in French, and sends the language', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    const fake = open()
    expect(await screen.findByRole('heading', { level: 1, name: 'Aide et commentaires' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Questions courantes' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'Une idée' }))
    expect(screen.getByRole('checkbox', { name: /Vous pouvez me répondre par courriel/ })).toBeInTheDocument()
    fireEvent.change(screen.getByRole('textbox', { name: 'Votre message' }), { target: { value: 'Bonjour' } })
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Merci')
    expect(fake.state.feedback[0]).toMatchObject({ kind: 'idea', language: 'fr-CA' })
    fireEvent.click(screen.getByText(plain(fr.help.q.invite)))
    expect(document.body).toHaveTextContent(plain(`« ${fr.household.createCode} »`))
  })
})

describe('Privacy notice about feedback and the error log', () => {
  it('says what feedback keeps and that the error log records the kind of app and Android crashes', async () => {
    renderApp(createFakeServices({ signedIn: true, household: true }).services, '/more/privacy')
    await screen.findByRole('heading', { name: 'Feedback you send' })
    const main = screen.getByRole('main')
    expect(within(main).getByText(/deleted after 180 days/)).toHaveTextContent('“You may answer me by email”')
    expect(within(main).getByText(/the Android app crashes/)).toHaveTextContent('the kind of app')
  })
})
