// Claims of docs/PHONE-TESTS.md (H, I, P, T) that no other test proved, so they need not be
// checked by hand. Each describe is named after its check.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import i18n from './i18n'
import { categoryFromTags } from './lib/barcode'
import { clearMemory } from './lib/memory'
import { savePendingInvite } from './lib/pendingInvite'
import type { PushDevice } from './lib/push'
import { Root } from './Root'
import type { Services } from './services/types'
import { createFakeServices, proposedChange, proposedItem } from './test/fakeServices'
import { renderApp } from './test/render'

// jsdom has no canvas: photo preparation is a stand-in. 15 a minute, as on the phone.
vi.mock('./lib/photos', async (orig) => ({
  ...(await orig<typeof import('./lib/photos')>()),
  preparePhoto: async (_file: Blob, location: string) => ({ jpegBase64: 'AAAA', location }),
  REQUESTS_PER_MINUTE: 15,
}))
// For the app's start file (H7): no service worker and no server in tests.
vi.mock('virtual:pwa-register', () => ({ registerSW: () => async () => undefined }))
vi.mock('./services/config', () => ({ servicesFromEnv: () => null }))

beforeEach(async () => {
  localStorage.clear()
  clearMemory()
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true })
  URL.createObjectURL = vi.fn(() => 'blob:photo')
  URL.revokeObjectURL = vi.fn()
  await act(() => i18n.changeLanguage('en'))
})

const home = () => createFakeServices({ signedIn: true, household: true })
const photo = () => new File(['x'], 'p.jpg', { type: 'image/jpeg' })

/** With the browser's own history, so Back works as on the phone. */
function renderWithHistory(services: Services, path: string) {
  window.history.pushState(null, '', path)
  return render(
    <BrowserRouter>
      <Root services={services} />
    </BrowserRouter>,
  )
}
/** Android's Back. */
const back = () =>
  act(async () => {
    const moved = new Promise((done) => window.addEventListener('popstate', done, { once: true }))
    window.history.back()
    await moved
  })

describe('H3: a “Recipes and list” member', () => {
  it('has no invite and no sharing in More → Household', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, myRole: 'recipes', otherMembers: [{ userId: 'u2', displayName: 'Alex', role: 'owner' }] })
    renderApp(fake.services, '/more/household')
    expect(await screen.findByRole('heading', { name: 'Chez nous' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Create an invite' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Share the app' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Manage/ })).not.toBeInTheDocument()
  })
})

describe('H4: a “Share the app” link', () => {
  it('Continue with my invitation, a name, Create household', async () => {
    // What opening /join/HOME2345 keeps.
    savePendingInvite('HOME2345')
    const { services, state } = createFakeServices()
    renderApp(services)
    fireEvent.click(await screen.findByRole('button', { name: 'Continue here without installing' }))
    expect(await screen.findByLabelText('Invitation code')).toHaveValue('HOME2345')
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Jordan' } })
    fireEvent.click(await screen.findByRole('button', { name: 'Create household' }))
    expect(await screen.findByRole('navigation', { name: 'Main navigation' })).toBeInTheDocument()
    expect(state.mine?.members).toHaveLength(1)
    expect(state.mine?.members[0].role).toBe('owner')
  })
})

describe('H6: the settings menu', () => {
  const phoneWithAlerts: PushDevice = {
    support: () => 'ok',
    permission: () => 'granted',
    requestPermission: async () => 'granted',
    current: async () => ({ endpoint: 'https://push.example.test/1', p256dh: 'p', auth: 'a' }),
    subscribe: async () => ({ endpoint: 'https://push.example.test/1', p256dh: 'p', auth: 'a' }),
    unsubscribe: async () => null,
    onPermissionChange: () => () => undefined,
  }

  it('each row with a setting says what is set', async () => {
    renderApp(home().services, '/more', phoneWithAlerts)
    const yours = await screen.findByRole('navigation', { name: 'Just for you' })
    await waitFor(() => expect(within(yours).getByRole('link', { name: /^Expiry alerts On for this phone · Morning 8/ })).toBeInTheDocument())
    // Time away (owner request 2026-12-30) is the third.
    expect(within(yours).getAllByRole('link')).toHaveLength(3)
    expect(within(yours).getByRole('link', { name: /^Time away Nothing planned/ })).toBeInTheDocument()
    const shared = screen.getByRole('navigation', { name: 'Shared with your household' })
    expect(within(shared).getByRole('link', { name: /^Food and recipes Food names: Français/ })).toBeInTheDocument()
    await waitFor(() => expect(within(shared).getByRole('link', { name: /^Stores 4 stores/ })).toBeInTheDocument())
    expect(screen.getByRole('link', { name: /^Account sasha@example\.com/ })).toBeInTheDocument()
  })

  it('the phone’s Back returns from a section to More', async () => {
    renderWithHistory(home().services, '/more')
    fireEvent.click(await screen.findByRole('link', { name: /^Stores/ }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Stores' })).toBeInTheDocument()
    await back()
    expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument()
  })
})

describe('H7: the chosen color after closing the app', () => {
  it('is applied again when the app starts', async () => {
    localStorage.setItem('theme:accent', '#4da3ff')
    document.documentElement.style.removeProperty('--color-accent')
    document.body.innerHTML = '<div id="root"></div>'
    await act(async () => void (await import('./main')))
    expect(document.documentElement.style.getPropertyValue('--color-accent')).toBe('#4da3ff')
    document.body.innerHTML = ''
  })
})

describe('H12: opening the app again', () => {
  it('shows the food at once, before the server answers', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 'm', name: 'Milk' }] })
    const first = renderApp(fake.services, '/inventory')
    await screen.findByText('Milk')
    first.unmount()
    const never = () => new Promise<never>(() => undefined)
    fake.services.households.getMine = never
    fake.services.inventory.list = never
    fake.services.auth.getSession = never
    fake.services.auth.remembered = () => ({ userId: 'u1', email: 'sasha@example.com', anonymous: false })
    renderApp(fake.services, '/inventory')
    expect(screen.getByText('Milk')).toBeInTheDocument()
  })
})

describe('I1: the category from a French name', () => {
  it('“Riz” goes to Grains and pasta, “Bananes” to Fruit', async () => {
    renderApp(home().services, '/inventory/new')
    const name = await screen.findByLabelText('Name')
    fireEvent.change(name, { target: { value: 'Riz' } })
    expect(screen.getByLabelText('Category')).toHaveValue('grains')
    fireEvent.change(name, { target: { value: 'Bananes' } })
    expect(screen.getByLabelText('Category')).toHaveValue('fruit')
  })
})

describe('I3: This month on Home', () => {
  async function remove(name: RegExp, why: RegExp) {
    fireEvent.click(await screen.findByRole('link', { name }))
    fireEvent.click(await screen.findByRole('button', { name: 'Remove from inventory' }))
    fireEvent.click(screen.getByRole('button', { name: why }))
  }
  const goHome = () => fireEvent.click(within(screen.getByRole('navigation', { name: 'Main navigation' })).getByRole('link', { name: 'Home' }))

  it('says “1 thrown out”; added by mistake is not counted; Undo takes it off', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 'e', name: 'Eggs' }, { id: 'm', name: 'Milk' }, { id: 'k', name: 'Kale' }] })
    renderApp(fake.services, '/inventory')
    await remove(/Eggs/, /Threw it out/)
    await screen.findByText('Eggs: thrown out.')
    await remove(/Milk/, /Added by mistake/)
    await screen.findByText('Milk: removed.')
    goHome()
    expect(await screen.findByRole('region', { name: 'This month' })).toHaveTextContent('1 thrown out')
    expect(screen.getByRole('region', { name: 'This month' })).toHaveTextContent('0 items used up')

    fireEvent.click(screen.getByRole('link', { name: /^Inventory/ }))
    await remove(/Kale/, /Threw it out/)
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    await screen.findByRole('link', { name: /Kale/ })
    goHome()
    await waitFor(() => expect(screen.getByRole('region', { name: 'This month' })).toHaveTextContent('1 thrown out'))
  })
})

describe('I14: the place after a barcode', () => {
  beforeEach(() => {
    // A stand-in camera and barcode reader that reads one code at once.
    Object.defineProperty(window, 'BarcodeDetector', {
      configurable: true,
      value: class {
        async detect() {
          return [{ rawValue: '0068100000000' }]
        }
      },
    })
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [{ stop: () => undefined }] })) },
    })
    Object.defineProperty(HTMLMediaElement.prototype, 'readyState', { configurable: true, get: () => 4 })
    HTMLMediaElement.prototype.play = vi.fn(async () => {})
  })
  afterEach(() => {
    delete (window as { BarcodeDetector?: unknown }).BarcodeDetector
  })

  it.each([
    ['Spaghetti', ['en:cereals-and-potatoes', 'en:pastas'], 'grains'],
    ['Diced tomatoes', ['en:vegetables-based-foods', 'en:canned-foods', 'en:canned-tomatoes'], 'canned'],
  ])('%s goes to the Pantry, with a category that fits', async (name, tags, category) => {
    const fake = home()
    fake.state.products['0068100000000'] = { name, quantity: 500, unit: 'g', category: categoryFromTags(tags) }
    renderApp(fake.services, '/inventory/new')
    fireEvent.click(await screen.findByRole('button', { name: 'Scan a barcode' }))
    expect(await screen.findByText(/Filled in from Open Food Facts/, {}, { timeout: 3000 })).toBeInTheDocument()
    expect(screen.getByLabelText('Category')).toHaveValue(category)
    expect(within(screen.getByRole('radiogroup', { name: 'Where' })).getByRole('radio', { checked: true })).toHaveAccessibleName('Pantry')
  })
})

describe('P1: the phone’s Back during a review', () => {
  it('Scan again shows the same review, and nothing was saved', async () => {
    const fake = home()
    fake.state.aiItems = [[proposedItem({ name: 'Eggs', canonicalName: 'egg' }), proposedItem({ name: 'Butter', canonicalName: 'butter' })]]
    renderWithHistory(fake.services, '/inventory')
    fireEvent.click(await screen.findByRole('link', { name: 'Scan a photo' }))
    fireEvent.change(await screen.findByTestId('camera-input'), { target: { files: [photo()] } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 1 photo' }))
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Eggs' }))
    await back()
    fireEvent.click(await screen.findByRole('link', { name: 'Scan a photo' }))
    expect(await screen.findByRole('checkbox', { name: 'Eggs' })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Butter' })).toBeChecked()
    expect(fake.state.items).toEqual([])
    expect(fake.state.aiPhotoCalls).toHaveLength(1)
  })
})

describe('P2: 20 photos', () => {
  it('shows how many are read, and after 15 that the rest start in a moment', async () => {
    const fake = home()
    const view = renderApp(fake.services, '/scan')
    fireEvent.change(await screen.findByTestId('gallery-input'), { target: { files: Array.from({ length: 20 }, photo) } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 20 photos' }))
    expect(screen.getByText(/Looking at your photos… \(\d+ of 20\)/)).toBeInTheDocument()
    expect(await screen.findByText(/\(15 of 20\)/)).toBeInTheDocument()
    expect(screen.getByText('The free AI reads 15 photos a minute: the rest start in a moment.')).toBeInTheDocument()
    expect(fake.state.aiPhotoCalls).toHaveLength(15)
    // Leaving stops the wait for the last five.
    view.unmount()
  })
})

describe('P4: Price Check after a receipt', () => {
  it('the store picked shows the receipt’s price once the food is on the list again', async () => {
    const fake = home()
    fake.state.aiItems = [[proposedItem({ name: 'Milk', canonicalName: 'milk', quantity: 4, unit: 'L', bought: true, price: { amount: 6.49, per: 'item' } })]]
    const line = { id: '1', name: 'Milk', quantity: null, recipeTitle: null, checked: false, createdAt: '2026-12-18T00:00:00Z' }
    fake.state.shoppingItems = [line]
    const scan = renderApp(fake.services, '/scan?in=receipt')
    fireEvent.change(await screen.findByTestId('camera-input'), { target: { files: [photo()] } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 1 photo' }))
    const store = await screen.findByRole('combobox', { name: 'Keep them in Price Check for' })
    await within(store).findByRole('option', { name: 'Super C' })
    fireEvent.change(store, { target: { value: 'st-superc' } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 1 item' }))
    await waitFor(() => expect(fake.state.shoppingItems[0].checked).toBe(true))
    scan.unmount()

    // The bought line is ticked; Price Check compares only what is still to buy.
    fake.state.shoppingItems = [line]
    renderApp(fake.services, '/prices')
    fireEvent.click(await screen.findByRole('button', { name: /^Milk/, expanded: false }))
    const superC = await screen.findByRole('button', { name: /^Change the price at Super C/ })
    expect(superC).toHaveTextContent('6.49')
    expect(superC).toHaveTextContent(/From a receipt, /)
  })
})

describe('T4: freezing part of a food', () => {
  it('“I froze 2 of the eggs”: 2 fewer in the fridge, 2 in the freezer', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 'eggs', name: 'Eggs', canonicalName: 'egg', category: 'eggs', quantity: 6, unit: 'pcs', location: 'fridge' }] })
    // What the AI answers for a part moved (the eval's "en-freeze-part").
    fake.state.aiChanges = [
      proposedChange({ action: 'update', itemId: 'eggs', name: 'eggs', quantity: 4, unit: 'pcs', location: null }),
      proposedChange({ action: 'add', name: 'Eggs', canonicalName: 'egg', category: 'eggs', quantity: 2, unit: 'pcs', location: 'freezer' }),
    ]
    renderApp(fake.services, '/inventory/update')
    fireEvent.change(await screen.findByLabelText('What did you eat, throw out or buy?'), { target: { value: 'I froze 2 of the eggs' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm 2 changes' }))
    await waitFor(() => expect(fake.state.items.map((i) => [i.location, i.quantity])).toEqual([['fridge', 4], ['freezer', 2]]))
  })
})
