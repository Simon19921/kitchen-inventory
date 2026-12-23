// Less crowded screens (owner request 2026-12-22: "crisp, not too cumbersome or overcrowded"),
// and the bugs fixed with them.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { exportFileName } from './lib/exportData'
import { setManualPrice } from './lib/prices'
import { savePendingInvite } from './lib/pendingInvite'
import { MAX_USED_NAMES, rememberNames, usedNames } from './lib/usedNames'
import { saveCity } from './lib/grocerypulse'
import { clearAllCaches } from './lib/cache'
import { ServiceError, type ShoppingItem } from './services/types'
import { createFakeServices, fakeRecipe, proposedChange, proposedItem } from './test/fakeServices'
import { renderApp } from './test/render'

// jsdom has no canvas: photo preparation is replaced by a stand-in.
vi.mock('./lib/photos', async (orig) => ({
  ...(await orig<typeof import('./lib/photos')>()),
  preparePhoto: async (_file: Blob, location: string) => ({ jpegBase64: 'AAAA', location }),
}))

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})
afterEach(() => {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true })
  Reflect.deleteProperty(navigator, 'wakeLock')
  vi.unstubAllGlobals()
})

const signedIn = () => createFakeServices({ signedIn: true, household: true })
const line = (id: string, name: string, checked = false, quantity: string | null = null): ShoppingItem => ({
  id, name, quantity, recipeTitle: null, checked, createdAt: `2026-12-18T00:00:0${id.length}Z`,
})
const photo = () => new File(['x'], 'p.jpg', { type: 'image/jpeg' })
/** Is `a` before `b` on the page. */
const before = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

describe('scan', () => {
  it('without a photo there is no Analyze button; with one it comes right after the photos, and the tips are folded', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    renderApp(signedIn().services, '/scan')
    const take = await screen.findByRole('button', { name: 'Take a photo' })
    expect(screen.queryByRole('button', { name: /^Analyze/ })).not.toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Tips for good photos' })).getByRole('group')).not.toHaveAttribute('open')

    fireEvent.change(screen.getByTestId('gallery-input'), { target: { files: [photo()] } })
    const analyze = screen.getByRole('button', { name: 'Analyze 1 photo' })
    expect(before(screen.getByRole('list', { name: 'Photos to analyze' }), analyze)).toBe(true)
    expect(before(analyze, take)).toBe(true)
    expect(analyze.className).toContain('bg-accent')
    expect(take.className).not.toContain('bg-accent')
  })

  it('review: the certainty is on the amount line, coloured only when low; retaking asks first', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    const fake = signedIn()
    fake.state.aiItems = [[proposedItem({ name: 'Eggs', canonicalName: 'egg', confidence: 0.9 }), proposedItem({ name: 'Jam', canonicalName: 'jam', confidence: 0.3 })]]
    renderApp(fake.services, '/scan')
    fireEvent.change(await screen.findByTestId('gallery-input'), { target: { files: [photo()] } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 1 photo' }))
    const sure = await screen.findByText('AI 90% sure')
    expect(sure.parentElement).toHaveTextContent(/· AI 90% sure$/)
    expect(sure).not.toHaveClass('text-warn')
    expect(screen.getByText('AI 30% sure')).toHaveClass('text-warn')

    fireEvent.click(screen.getByRole('button', { name: 'Retake photos' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('heading', { name: 'Detected items' })).toBeInTheDocument()
    // Sticky only once nothing is left to check.
    const confirm = screen.getByRole('button', { name: /^Confirm/ }).parentElement!
    expect(confirm).not.toHaveClass('sticky')
    fireEvent.click(screen.getByRole('button', { name: 'It’s right' }))
    expect(screen.getByRole('button', { name: /^Confirm/ }).parentElement).toHaveClass('sticky')
  })
})

describe('tell the app', () => {
  it('examples only while the field is empty; the hint goes once there is a result', async () => {
    const fake = signedIn()
    fake.state.aiChanges = [proposedChange({ action: 'add', name: 'Bread' })]
    renderApp(fake.services, '/inventory/update')
    const field = await screen.findByLabelText('What did you eat, throw out or buy?')
    expect(screen.getByLabelText('Examples')).toBeInTheDocument()
    expect(field).toHaveAccessibleDescription(/Write it the way you would say it/)
    fireEvent.change(field, { target: { value: 'we bought bread' } })
    expect(screen.queryByLabelText('Examples')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Read my change' }))
    await screen.findByRole('heading', { name: 'Proposed changes' })
    expect(screen.queryByText(/Write it the way you would say it/)).not.toBeInTheDocument()
  })

  it('Back after a sentence from Home shows it again without reading it a second time', async () => {
    const fake = signedIn()
    fake.state.aiChanges = [proposedChange({ action: 'add', name: 'Bread' })]
    fake.state.aiRecipeWish = { dish: 'butter chicken', save: true }
    fake.state.recipeAnswers = [[fakeRecipe({ title: 'Butter chicken' })]]
    renderApp(fake.services)
    const sentence = 'We bought bread; save a recipe like butter chicken'
    fireEvent.change(await screen.findByRole('textbox', { name: 'Tell the app what you ate, threw out or bought' }), { target: { value: sentence } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    fireEvent.click(await screen.findByRole('link', { name: 'See saved recipes' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Back' }))
    expect(await screen.findByLabelText('What did you eat, throw out or buy?')).toHaveValue(sentence)
    await act(() => new Promise((r) => setTimeout(r, 20)))
    expect(fake.state.aiTextCalls).toHaveLength(1)
    // What was proposed and not confirmed yet is still there (2026-12-23).
    expect(screen.getByRole('heading', { name: 'Proposed changes' })).toBeInTheDocument()
  })
})

describe('shopping list', () => {
  it('a line taken off can be put back, ticked as it was', async () => {
    const fake = signedIn()
    fake.state.shoppingItems = [line('a', 'Milk', true, '2 L'), line('bb', 'Eggs')]
    renderApp(fake.services, '/list')
    fireEvent.click(await screen.findByRole('button', { name: 'In the cart (1)' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove Milk' }))
    expect(await screen.findByText('Removed: Milk.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(fake.state.shoppingItems.find((i) => i.name === 'Milk')).toMatchObject({ quantity: '2 L', checked: true }))
    expect(screen.queryByText('Removed: Milk.')).not.toBeInTheDocument()
  })

  it('the amount and the name of a line can be changed in place', async () => {
    const fake = signedIn()
    fake.state.shoppingItems = [line('a', 'Milk', false, '2 L')]
    renderApp(fake.services, '/list')
    fireEvent.click(await screen.findByRole('button', { name: 'Change Milk on the list' }))
    const form = screen.getByRole('form', { name: 'Milk' })
    fireEvent.change(within(form).getByLabelText('Amount'), { target: { value: ' 4 L ' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(fake.state.shoppingItems).toMatchObject([{ id: 'a', name: 'Milk', quantity: '4 L', checked: false }]))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Change Milk on the list' })).toHaveFocus())
    expect(screen.queryByRole('form', { name: 'Milk' })).not.toBeInTheDocument()
  })

  it('Undo adds nothing when the other phone has already put it back', async () => {
    const fake = signedIn()
    fake.state.shoppingItems = [line('a', 'Milk')]
    renderApp(fake.services, '/list')
    fireEvent.click(await screen.findByRole('button', { name: 'Change Milk on the list' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove Milk' }))
    await screen.findByText('Removed: Milk.')
    act(() => fake.remoteShoppingChange({ type: 'upsert', item: line('other', 'milk') }))
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await act(() => new Promise((r) => setTimeout(r, 20)))
    expect(fake.state.shoppingItems.map((i) => i.id)).toEqual(['other'])
  })

  it('suggests up to five matching names, and adds the one tapped', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 'm', name: 'Mayonnaise' }] })
    fake.state.regulars = [{ id: 'r', name: 'Maple syrup', quantity: '1' }]
    fake.state.shoppingItems = [line('a', 'Mango')]
    rememberNames('h1', ['Margarine', 'Marmalade', 'Mango', 'Mascarpone', 'Matcha', 'Bread'])
    renderApp(fake.services, '/list')
    fireEvent.change(await screen.findByLabelText('Add an item'), { target: { value: 'ma' } })
    const list = await screen.findByRole('list', { name: 'Suggestions' })
    await waitFor(() => expect(within(list).getAllByRole('button')[0]).toHaveTextContent('Maple syrup (1)'))
    const names = within(list).getAllByRole('button').map((b) => b.textContent)
    // The regulars, then the inventory, then names used before; "Mango" is already on the list.
    expect(names).toEqual(['Maple syrup (1)', 'Mayonnaise', 'Margarine', 'Marmalade', 'Mascarpone'])
    fireEvent.click(within(list).getByRole('button', { name: 'Mayonnaise' }))
    await waitFor(() => expect(fake.state.shoppingItems.map((i) => i.name)).toContain('Mayonnaise'))
    await waitFor(() => expect(screen.getByLabelText('Add an item')).toHaveValue(''))
  })

  it('the names are kept newest first, at most 200, and go with the other copies on sign-out', () => {
    rememberNames('h1', Array.from({ length: 250 }, (_, i) => `Food ${i}`))
    rememberNames('h1', ['FOOD 3'])
    expect(usedNames('h1')).toHaveLength(MAX_USED_NAMES)
    expect(usedNames('h1')[0]).toBe('FOOD 3')
    clearAllCaches()
    expect(usedNames('h1')).toEqual([])
  })

  it('keeps the screen on only while something is left to buy', async () => {
    const release = vi.fn(async () => {})
    const request = vi.fn(async () => ({ release }))
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true })
    const fake = signedIn()
    fake.state.shoppingItems = [line('a', 'Milk')]
    renderApp(fake.services, '/list')
    fireEvent.click(await screen.findByRole('checkbox', { name: /Milk/ }))
    await waitFor(() => expect(release).toHaveBeenCalled())
    expect(request).toHaveBeenCalledWith('screen')
    // Nothing left to buy: the cart opens by itself, and the regulars come after the list.
    expect(screen.getByRole('button', { name: 'In the cart (1)' })).toHaveAttribute('aria-expanded', 'true')
    expect(before(screen.getByRole('button', { name: 'In the cart (1)' }), screen.getByRole('region', { name: 'Regulars' }))).toBe(true)
  })
})

describe('Price Check', () => {
  it('says what splitting saves only when it does; with a city chosen, its source is at the bottom', async () => {
    saveCity('montreal')
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ stores: [] }) })))
    const fake = signedIn()
    fake.state.shoppingItems = [line('a', 'Milk'), line('bb', 'Eggs')]
    setManualPrice('h1', 'st-metro', 'Milk', { price: 5, size: null, onSale: false })
    setManualPrice('h1', 'st-metro', 'Eggs', { price: 3, size: null, onSale: false })
    renderApp(fake.services, '/prices')
    const summary = await screen.findByRole('region', { name: 'Summary' })
    expect(within(summary).queryByText(/Splitting|Each item/)).not.toBeInTheDocument()
    const fold = screen.getByRole('button', { name: 'Add or update prices' })
    expect(before(summary, fold)).toBe(true)
    const source = screen.getByRole('region', { name: 'Where the prices come from' })
    expect(before(fold, source)).toBe(true)
    expect(source.querySelector('details')).not.toHaveAttribute('open')
  })

  it.each(['/prices', '/prices/flyer'])('%s: stores that can’t load show the error and Retry, not a spinner for ever', async (path) => {
    const fake = signedIn()
    fake.state.shoppingItems = [line('a', 'Milk')]
    const list = fake.services.stores.list
    fake.services.stores.list = async () => {
      throw new ServiceError('network')
    }
    renderApp(fake.services, path)
    expect(await screen.findByRole('alert')).toHaveTextContent(i18n.t('errors.network'))
    fake.services.stores.list = list
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Metro')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('sign-in', () => {
  it('only the code card is open; the email and the install steps are closed rows', async () => {
    renderApp(createFakeServices().services)
    expect(await screen.findByRole('button', { name: 'Continue' })).toBeInTheDocument()
    for (const name of ['Already have an account?', 'Install the app']) {
      const row = screen.getAllByText(name)[0].closest('details')!
      expect(row).not.toHaveAttribute('open')
    }
  })

  it('an invite link in a browser tab keeps the install steps in view', async () => {
    savePendingInvite('ABCDEFGH')
    renderApp(createFakeServices().services)
    const heading = await screen.findByRole('heading', { name: 'Install the app' })
    expect(heading.closest('details')).toBeNull()
  })
})

describe('settings', () => {
  it.each([false, true])('signing out offline says so and keeps this phone’s alerts (guest: %s)', async (guest) => {
    const fake = createFakeServices({ signedIn: true, household: true, guest })
    const unsubscribe = vi.fn(async () => 'https://push.example.test/1')
    renderApp(fake.services, '/more/account', {
      support: () => 'ok',
      permission: () => 'granted',
      requestPermission: async () => 'granted',
      current: async () => null,
      subscribe: async () => ({ endpoint: 'e', p256dh: 'p', auth: 'a' }),
      unsubscribe,
      onPermissionChange: () => () => undefined,
    })
    const out = await screen.findByRole('button', { name: 'Sign out' })
    fake.state.offline = true
    fireEvent.click(out)
    if (guest) fireEvent.click(screen.getByRole('button', { name: 'Sign out anyway' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(i18n.t('errors.network'))
    expect(unsubscribe).not.toHaveBeenCalled()
    expect(fake.state.session).not.toBeNull()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sign out' })).toBeEnabled())
    expect(screen.getByRole('button', { name: 'Sign out' })).not.toHaveAttribute('aria-busy')
  })

  it('signing out while in no household also stops this phone’s alerts, and nothing of the old household stays', async () => {
    localStorage.setItem('cache:shopping:old', '["Milk"]')
    const fake = createFakeServices({ signedIn: true })
    const unsubscribe = vi.fn(async () => null)
    renderApp(fake.services, '/', {
      support: () => 'ok',
      permission: () => 'granted',
      requestPermission: async () => 'granted',
      current: async () => null,
      subscribe: async () => ({ endpoint: 'e', p256dh: 'p', auth: 'a' }),
      unsubscribe,
      onPermissionChange: () => () => undefined,
    })
    const out = await screen.findByRole('button', { name: 'Sign out' })
    expect(localStorage.getItem('cache:shopping:old')).toBeNull()
    fireEvent.click(out)
    await waitFor(() => expect(fake.state.session).toBeNull())
    expect(unsubscribe).toHaveBeenCalled()
  })

  it('joining and starting a household are folded; Leave is at the bottom of the page', async () => {
    renderApp(signedIn().services, '/more/household')
    for (const name of ['Join another household', 'Start another household']) {
      expect((await screen.findByRole('heading', { name })).closest('details')).not.toHaveAttribute('open')
    }
    const leave = screen.getByRole('button', { name: 'Leave household' })
    expect(before(screen.getByRole('heading', { name: 'Start another household' }), leave)).toBe(true)
  })

  it('privacy: every section folded, the no-ads line in view', async () => {
    renderApp(signedIn().services, '/more/privacy')
    expect(await screen.findByText('No ads and no tracking.')).toBeVisible()
    for (const name of ['What the app keeps', 'What goes to Google’s AI', 'Errors and sign-in emails']) {
      expect(screen.getByRole('heading', { level: 2, name }).closest('details')).not.toHaveAttribute('open')
    }
  })

  it('food: adding a site and the hidden recipes are folded', async () => {
    renderApp(signedIn().services, '/more/food')
    expect((await screen.findByRole('heading', { name: 'Add a site' })).closest('details')).not.toHaveAttribute('open')
    expect(screen.getByRole('heading', { name: 'Hidden recipes' }).closest('details')).not.toHaveAttribute('open')
  })

  it('the export file is named with the date where the phone is', () => {
    vi.stubEnv('TZ', 'America/Toronto')
    // 23:30 on the 18th in Montréal is already the 19th in UTC.
    expect(exportFileName(new Date('2026-12-19T04:30:00Z'))).toBe('kitchen-inventory-2026-12-18.json')
    vi.unstubAllEnvs()
  })

  it.each(['en', 'fr-CA'])('help: no question or answer shows a raw {{name}} (%s)', async (lang) => {
    await act(() => i18n.changeLanguage(lang))
    renderApp(signedIn().services, '/more/help')
    const heading = await screen.findByRole('heading', { name: i18n.t('help.faqTitle') })
    const card = heading.closest('section')!
    expect(card.querySelectorAll('details').length).toBeGreaterThan(0)
    expect(card.textContent).not.toContain('{{')
    expect(card.textContent).not.toMatch(/help\.[qa]\./)
  })
})
