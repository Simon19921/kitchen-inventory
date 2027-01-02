import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { clearMemory } from './lib/memory'
import { manualPrice } from './lib/prices'
import { foundByRetry, mergeDetected, type ReviewItem } from './lib/proposals'
import { ServiceError } from './services/types'
import { createFakeServices, proposedItem } from './test/fakeServices'
import { renderApp } from './test/render'

// jsdom has no canvas: stand-ins for the photo and flyer page preparation.
vi.mock('./lib/photos', async (orig) => ({
  ...(await orig<typeof import('./lib/photos')>()),
  preparePhoto: async (_file: Blob, location: string) => ({ jpegBase64: 'AAAA', location }),
  prepareImage: async () => 'PAGE',
  REQUESTS_PER_MINUTE: 1000,
}))

let urls = 0
beforeEach(async () => {
  localStorage.clear()
  clearMemory()
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true })
  await act(() => i18n.changeLanguage('en'))
  URL.createObjectURL = vi.fn(() => `blob:${++urls}`)
  URL.revokeObjectURL = vi.fn()
})

const photo = () => new File(['x'], 'p.jpg', { type: 'image/jpeg' })
const eggs = proposedItem({ name: 'Eggs', canonicalName: 'egg' })
const butter = proposedItem({ name: 'Butter', canonicalName: 'butter' })
const home = () => createFakeServices({ signedIn: true, household: true })

async function analyze(count: number) {
  fireEvent.change(await screen.findByTestId('gallery-input'), { target: { files: Array.from({ length: count }, photo) } })
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^Analyze ${count} photo`) }))
}

/** Requests wait until the test lets them go. */
function hold(fake: ReturnType<typeof home>) {
  const real = fake.services.ai.analyzePhotos
  const waiting: (() => void)[] = []
  fake.services.ai.analyzePhotos = async (...args) => {
    await new Promise<void>((r) => waiting.push(r))
    return real(...args)
  }
  return {
    waiting,
    release: () => act(async () => {
      waiting.splice(0).forEach((r) => r())
      await new Promise((r) => setTimeout(r, 20))
    }),
  }
}

it('signing out drops an unfinished review: whoever signs in next does not see it', async () => {
  const fake = home()
  fake.state.aiItems = [[eggs]]
  const first = renderApp(fake.services, '/scan')
  await analyze(1)
  await screen.findByRole('checkbox', { name: 'Eggs' })
  first.unmount()
  const again = renderApp(fake.services, '/scan')
  expect(await screen.findByRole('checkbox', { name: 'Eggs' })).toBeInTheDocument()
  again.unmount()
  const app = renderApp(fake.services, '/')
  await act(() => fake.services.auth.signOut())
  app.unmount()
  await fake.services.auth.signInAsGuest('en')
  renderApp(fake.services, '/scan')
  expect(await screen.findByTestId('gallery-input')).toBeInTheDocument()
  expect(screen.queryByRole('checkbox', { name: 'Eggs' })).not.toBeInTheDocument()
})

describe('leaving Scan while photos are read', () => {
  it('keeps what was read; the rest are not sent and count as unread', async () => {
    const fake = home()
    fake.state.aiItems = [[eggs], [butter]]
    const held = hold(fake)
    const first = renderApp(fake.services, '/scan')
    await analyze(6)
    await waitFor(() => expect(held.waiting).toHaveLength(4))
    first.unmount()
    await held.release()
    expect(fake.state.aiPhotoCalls).toHaveLength(4)
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()

    renderApp(fake.services, '/scan')
    expect(await screen.findByRole('heading', { name: 'Detected items' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Eggs' })).toBeChecked()
    expect(screen.getByRole('alert')).toHaveTextContent('2 photos could not be read.')
  })

  it('shows the review when back before the answers arrive', async () => {
    const fake = home()
    fake.state.aiItems = [[eggs]]
    const held = hold(fake)
    const first = renderApp(fake.services, '/scan')
    await analyze(1)
    await waitFor(() => expect(held.waiting).toHaveLength(1))
    first.unmount()
    renderApp(fake.services, '/scan')
    expect(await screen.findByText(/Looking at your photos/)).toBeInTheDocument()
    await held.release()
    expect(await screen.findByRole('checkbox', { name: 'Eggs' })).toBeChecked()
  })

  it('frees the previews when nothing was read', async () => {
    const fake = home()
    fake.state.aiItems = [new ServiceError('ai_busy')]
    const held = hold(fake)
    const first = renderApp(fake.services, '/scan')
    await analyze(1)
    await waitFor(() => expect(held.waiting).toHaveLength(1))
    first.unmount()
    await held.release()
    expect(URL.revokeObjectURL).toHaveBeenCalled()
    renderApp(fake.services, '/scan')
    expect(await screen.findByTestId('gallery-input')).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: /^Photo 1/ })).not.toBeInTheDocument()
  })
})

describe('trying unread photos again', () => {
  async function partly(fake: ReturnType<typeof home>) {
    fake.state.aiItems = [[eggs], new ServiceError('ai_busy')]
    renderApp(fake.services, '/scan')
    await analyze(2)
    await screen.findByRole('heading', { name: 'Detected items' })
  }

  it('sends only those, adds what is new and keeps what was changed; no Confirm meanwhile', async () => {
    const fake = home()
    await partly(fake)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Eggs' }))
    const held = hold(fake)
    fake.state.aiItems = [[eggs, butter]]
    fireEvent.click(screen.getByRole('button', { name: 'Try the unread photo again' }))
    expect(screen.getByRole('button', { name: /^Confirm/ })).toBeDisabled()
    await waitFor(() => expect(held.waiting).toHaveLength(1))
    await held.release()
    expect(await screen.findByRole('checkbox', { name: 'Butter' })).toBeChecked()
    expect(screen.getAllByRole('checkbox', { name: 'Eggs' })).toHaveLength(1)
    expect(screen.getByRole('checkbox', { name: 'Eggs' })).not.toBeChecked()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(fake.state.aiPhotoCalls).toHaveLength(3)
  })

  it('keeps the note when it fails again', async () => {
    const fake = home()
    await partly(fake)
    fake.state.aiItems = [new ServiceError('ai_busy')]
    fireEvent.click(screen.getByRole('button', { name: 'Try the unread photo again' }))
    await waitFor(() => expect(fake.state.aiPhotoCalls).toHaveLength(3))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Try the unread photo again' })).toBeEnabled())
    expect(screen.getByRole('alert')).toHaveTextContent('1 photo could not be read.')
  })

  it('a second look at a groceries photo does not buy the same food twice; another photo can', () => {
    const pasta = { ...eggs, name: 'Pâtes fraîches', canonicalName: 'fresh pasta', bought: true, photo: 0 }
    const row: ReviewItem = { ...pasta, key: 'd0', include: true, answered: false }
    expect(foundByRetry([row], [pasta], [{ ...pasta, name: 'Pates fraiche' }])).toEqual([])
    expect(foundByRetry([row], [pasta], [{ ...pasta, photo: 1 }])).toHaveLength(1)
    // Dough is not pasta, and some for the freezer is not the same food read twice.
    expect(foundByRetry([row], [pasta], [{ ...pasta, name: 'Pâte fraîche', canonicalName: 'dough' }])).toHaveLength(1)
    expect(foundByRetry([row], [pasta], [{ ...pasta, location: 'freezer' }])).toHaveLength(1)
  })

  it('unread photos tried again keep all they hold, even next to a row typed by hand', () => {
    const milk = { ...eggs, name: 'Milk', canonicalName: 'milk', quantity: 1, unit: 'L', bought: true }
    const typed: ReviewItem = { ...milk, quantity: null, unit: null, photo: 1, key: 'h', include: true, answered: true, added: 'hand' }
    expect(foundByRetry([typed], [{ ...eggs, photo: 0 }], [{ ...milk, photo: 1 }, { ...milk, photo: 2 }])).toEqual([expect.objectContaining({ quantity: 2 })])
  })

  it('matches against the name as read, so a renamed row is not added twice', () => {
    const row: ReviewItem = { ...eggs, name: 'Quail eggs', key: 'd0', include: true, answered: true }
    expect(foundByRetry([row], [eggs], [{ ...eggs, photo: 1 }])).toEqual([])
    expect(foundByRetry([row], [eggs], [{ ...eggs, name: 'Quail eggs', photo: 1 }])).toEqual([])
  })
})

describe('the review', () => {
  it('says so when the amount is not a number, and holds Confirm while the row is ticked', async () => {
    const fake = home()
    fake.state.aiItems = [[eggs]]
    renderApp(fake.services, '/scan')
    await analyze(1)
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Eggs' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Quantity' }), { target: { value: 'abc' } })
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a number')
    expect(screen.getByRole('button', { name: /^Confirm/ })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Done editing Eggs' }))
    expect(screen.getByText(/Enter a number/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Edit Eggs' }))
    expect(screen.getByRole('textbox', { name: 'Quantity' })).toHaveValue('abc')
    fireEvent.change(screen.getByRole('textbox', { name: 'Quantity' }), { target: { value: '3' } })
    expect(screen.getByRole('button', { name: /^Confirm/ })).toBeEnabled()
  })

  it('proposes the store the receipt prices were last kept at', async () => {
    const fake = home()
    const line = proposedItem({ name: 'Milk', bought: true, price: { amount: 6, per: 'item' } })
    fake.state.aiItems = [[line], [line]]
    const pick = async () => {
      const view = renderApp(fake.services, '/scan?in=receipt')
      await analyze(1)
      const box = await screen.findByRole('combobox', { name: 'Keep them in Price Check for' })
      await within(box).findByRole('option', { name: 'Super C' })
      return { view, box }
    }
    const a = await pick()
    fireEvent.change(a.box, { target: { value: 'st-superc' } })
    a.view.unmount()
    clearMemory()
    const b = await pick()
    expect(b.box).toHaveValue('st-superc')
    fireEvent.click(screen.getByRole('button', { name: /^Confirm/ }))
    await waitFor(() => expect(manualPrice('h1', 'st-superc', 'Milk')).toMatchObject({ price: 6 }))
  })
})

describe('a receipt in overlapping parts', () => {
  const line = (name: string, quantity: number, p: number) => proposedItem({ name, quantity, unit: null, bought: true, location: 'fridge', price: { amount: 2, per: 'item' }, photo: p })

  it('recognizes the overlap line of a food listed twice in the first part', () => {
    const out = mergeDetected([[line('Yogurt', 1, 0), line('Yogurt', 1, 0)], [line('Yogurt', 1, 1)]], new Set([0, 1]))
    expect(out.map((i) => i.quantity)).toEqual([2])
  })

  it('each line stands for one line of each other part only', () => {
    const out = mergeDetected([[line('Yogurt', 1, 0)], [line('Yogurt', 1, 1), line('Yogurt', 1, 1)]], new Set([0, 1]))
    expect(out.map((i) => i.quantity)).toEqual([2])
  })
})

describe('leaving the flyer scan', () => {
  it('keeps the deals being read and their review', async () => {
    const fake = home()
    fake.state.shoppingItems = [{ id: '1', name: 'Butter', quantity: null, recipeTitle: null, checked: false, createdAt: '2026-12-18T00:00:00Z' }]
    fake.state.aiFlyerDeals = [{ name: 'Beurre', brand: null, price: 4, per: 'item', size: null, until: null, listItem: 'Butter' }]
    const real = fake.services.ai.readFlyer
    let release = () => {}
    fake.services.ai.readFlyer = async (...args) => {
      await new Promise<void>((r) => (release = r))
      return real(...args)
    }
    const first = renderApp(fake.services, '/prices/flyer')
    fireEvent.click(await screen.findByRole('radio', { name: 'Maxi' }))
    fireEvent.change(screen.getByTestId('flyer-gallery'), { target: { files: [photo()] } })
    await act(() => new Promise((r) => setTimeout(r, 10)))
    first.unmount()
    const second = renderApp(fake.services, '/prices/flyer')
    await act(async () => {
      release()
      await new Promise((r) => setTimeout(r, 10))
    })
    fireEvent.click(await screen.findByRole('checkbox', { name: /^Butter/ }))
    second.unmount()
    renderApp(fake.services, '/prices/flyer')
    expect(await screen.findByRole('checkbox', { name: /^Butter/ })).not.toBeChecked()
    expect(screen.getByRole('heading', { name: 'Flyer: Maxi' })).toBeInTheDocument()
  })
})

describe('a receipt line cut where two photos meet, whose other half comes later (2027-01-02)', () => {
  const yogurt = (photo: number, o: { edge?: 'top' | 'bottom'; price?: boolean } = {}) =>
    proposedItem({ name: 'Yogurt', canonicalName: 'yogurt', photo, bought: true, location: 'fridge', quantity: 1, unit: 'pcs', ...(o.price === false ? {} : { price: { amount: 4.5, per: 'item' as const } }), ...(o.edge ? { edge: o.edge } : {}) })
  const asRows = (items: ReturnType<typeof mergeDetected>) => items.map((it, i): ReviewItem => ({ ...it, key: `k${i}`, include: true, answered: false }))
  const total = (items: { quantity: number | null }[]) => items.reduce((n, i) => n + (i.quantity ?? 0), 0)
  const both = new Set([0, 1])

  it('the first photo unread: its whole line comes beside the cut row, and the cut row can be unticked', () => {
    const read = [yogurt(1, { edge: 'top', price: false }), yogurt(1)]
    const rows = mergeDetected([read], both)
    expect(rows.map((r) => r.quantity)).toEqual([1, 1])
    const added = foundByRetry(asRows(rows), read, [yogurt(0)], both)
    expect(added).toHaveLength(1)
    expect(total([...rows, ...added].filter((r) => r.price))).toBe(2)
  })

  it('Look again at the next photo brings the whole line that its first read missed', () => {
    const read = [yogurt(0), yogurt(0, { edge: 'bottom', price: false }), proposedItem({ name: 'Rice', photo: 1, bought: true, location: 'pantry' })]
    const rows = mergeDetected([read], both)
    expect(rows.filter((r) => r.name === 'Yogurt').map((r) => r.quantity)).toEqual([1, 1])
    const added = foundByRetry(asRows(rows), read, [yogurt(1)], both)
    expect(added).toHaveLength(1)
    expect(total([...rows, ...added].filter((r) => r.name === 'Yogurt' && r.price))).toBe(2)
  })

  it('a cut line identical to the line that holds it is one line: the two packages still add up to 2', () => {
    const rows = mergeDetected([[yogurt(0), yogurt(0, { edge: 'bottom' })], [yogurt(1)]], both)
    expect(rows.map((r) => r.quantity)).toEqual([2])
  })
})

describe('a line cut in both photos, the earlier photo read only on a second try (2027-01-02)', () => {
  const chicken = (photo: number, o: { edge?: 'top' | 'bottom'; price?: boolean } = {}) =>
    proposedItem({ name: 'Poulet', canonicalName: 'chicken', photo, bought: true, location: 'fridge', quantity: 1, unit: 'pcs', ...(o.price ? { price: { amount: 12.49, per: 'item' as const } } : {}), ...(o.edge ? { edge: o.edge } : {}) })
  const asRows = (items: ReturnType<typeof mergeDetected>) => items.map((it, i): ReviewItem => ({ ...it, key: `k${i}`, include: true, answered: false }))
  const both = new Set([0, 1])

  it('two packages: untick what the note names and two are left, and the count says 2', async () => {
    const { receiptTally } = await import('./lib/receiptCount')
    const read = [chicken(1, { edge: 'top' }), chicken(1, { price: true })]
    const rows = mergeDetected([read], both)
    expect(rows).toHaveLength(2)
    for (const half of [chicken(0, { edge: 'bottom' }), chicken(0, { edge: 'bottom', price: true })]) {
      const added = foundByRetry(asRows(rows), read, [half], both)
      const tally = receiptTally([...read, half], both, {})!
      expect(tally.total).toBe(2)
      // Each reading named as maybe twice has its own row: unticking one leaves both packages.
      expect(rows.length + added.length - tally.cutTwice.length).toBe(2)
    }
  })
})
