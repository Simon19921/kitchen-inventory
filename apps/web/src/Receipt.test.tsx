import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { manualPrice } from './lib/prices'
import { createFakeServices, proposedItem } from './test/fakeServices'
import { renderApp } from './test/render'

// jsdom has no canvas: photo preparation is replaced by a stand-in that keeps the place.
vi.mock('./lib/photos', async (orig) => ({
  ...(await orig<typeof import('./lib/photos')>()),
  preparePhoto: async (_file: Blob, location: string) => ({ jpegBase64: 'AAAA', location }),
  REQUESTS_PER_MINUTE: 1000,
}))

beforeEach(async () => {
  localStorage.clear()
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true })
  await act(() => i18n.changeLanguage('en'))
  URL.createObjectURL = vi.fn(() => 'blob:photo')
  URL.revokeObjectURL = vi.fn()
})

const photo = () => new File(['x'], 'p.jpg', { type: 'image/jpeg' })
const line = (id: string, name: string) => ({ id, name, quantity: null, recipeTitle: null, checked: false, createdAt: `2026-12-18T00:00:0${id}Z` })

function receiptFake() {
  const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 'm1', name: 'Milk 2%', quantity: 1, unit: 'L', location: 'fridge' }] })
  fake.state.aiItems = [
    [
      proposedItem({ name: 'Milk 2%', canonicalName: 'milk', category: 'dairy', quantity: 4, unit: 'L', matchId: 'm1', bought: true, price: { amount: 6.49, per: 'item' } }),
      proposedItem({ name: 'Bananas', canonicalName: 'banana', category: 'fruit', quantity: 1200, unit: 'g', location: 'pantry', bought: true, price: { amount: 1.74, per: 'kg' } }),
      proposedItem({ name: 'Rice', canonicalName: 'rice', quantity: 2, unit: 'kg', location: 'pantry', bought: true }),
    ],
  ]
  fake.state.shoppingItems = [line('1', 'Milk'), line('2', 'Bread')]
  return fake
}

async function scanReceipt() {
  fireEvent.click(await screen.findByRole('radio', { name: 'Receipt' }))
  expect(screen.getByRole('note')).toHaveTextContent('Photograph only the list of items. Hide the card number, name')
  expect(screen.getByRole('region', { name: 'Tips for good photos' })).toHaveTextContent('A long receipt takes one photo per part')
  fireEvent.change(screen.getByTestId('camera-input'), { target: { files: [photo()] } })
  expect(screen.getByRole('img', { name: 'Photo 1, Receipt' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Analyze 1 photo' }))
  await screen.findByRole('heading', { name: 'Detected items' })
}

describe('a grocery receipt', () => {
  it('tops up the inventory, ticks the list, and keeps the prices on this phone for the store picked', async () => {
    const fake = receiptFake()
    renderApp(fake.services, '/scan')
    await scanReceipt()
    expect(fake.state.aiPhotoCalls).toEqual([[{ jpegBase64: 'AAAA', location: 'receipt' }]])
    expect(screen.getByText(/4 L · Fridge · \$6\.49/)).toBeInTheDocument()
    expect(screen.getByText(/\$1\.74\/kg/)).toBeInTheDocument()
    expect(screen.getByText('Adds to Milk 2% (Fridge · 1 L): 5 L after saving.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'The prices of 2 items on this receipt' })).toBeInTheDocument()
    const store = await screen.findByRole('combobox', { name: 'Keep them in Price Check for' })
    expect(store).toHaveValue('')
    // The household's stores load after the box shows: pick one once it is listed.
    await within(store).findByRole('option', { name: 'Super C' })
    fireEvent.change(store, { target: { value: 'st-superc' } })
    expect(store).toHaveValue('st-superc')

    fireEvent.click(screen.getByRole('button', { name: 'Confirm 3 items' }))
    await screen.findByRole('group', { name: 'Items' })
    expect(fake.state.items.map((i) => [i.name, i.quantity, i.unit])).toEqual([
      ['Milk 2%', 5, 'L'],
      ['Bananas', 1200, 'g'],
      ['Rice', 2, 'kg'],
    ])
    expect(fake.state.shoppingItems.map((i) => [i.name, i.checked])).toEqual([
      ['Milk', true],
      ['Bread', false],
    ])
    // Under the food's name and under the list line it covers, for Super C only; per kg for bananas.
    expect(manualPrice('h1', 'st-superc', 'Milk 2%')).toMatchObject({ price: 6.49, size: null, onSale: false })
    expect(manualPrice('h1', 'st-superc', 'Milk')).toMatchObject({ price: 6.49 })
    expect(manualPrice('h1', 'st-superc', 'Bananas')).toMatchObject({ price: 1.74, size: '1 kg' })
    expect(manualPrice('h1', 'st-superc', 'Rice')).toBeNull()
    expect(manualPrice('h1', 'st-metro', 'Milk')).toBeNull()
  })

  it('keeps the price under a line already ticked in the store', async () => {
    const fake = receiptFake()
    fake.state.shoppingItems = [{ ...line('1', 'Milk'), checked: true }]
    renderApp(fake.services, '/scan')
    await scanReceipt()
    const store = await screen.findByRole('combobox', { name: 'Keep them in Price Check for' })
    await within(store).findByRole('option', { name: 'Super C' })
    fireEvent.change(store, { target: { value: 'st-superc' } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 3 items' }))
    await screen.findByRole('group', { name: 'Items' })
    expect(manualPrice('h1', 'st-superc', 'Milk')).toMatchObject({ price: 6.49 })
  })

  it('keeps no price unless a store is picked', async () => {
    const fake = receiptFake()
    renderApp(fake.services, '/scan?in=receipt')
    fireEvent.change(await screen.findByTestId('camera-input'), { target: { files: [photo()] } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 1 photo' }))
    await screen.findByRole('heading', { name: 'Detected items' })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 3 items' }))
    await screen.findByRole('group', { name: 'Items' })
    for (const store of ['st-metro', 'st-superc', 'st-maxi', 'st-iga']) expect(manualPrice('h1', store, 'Milk')).toBeNull()
  })

  it('a Confirm that fails keeps no price (typed prices stay as they were)', async () => {
    const fake = receiptFake()
    renderApp(fake.services, '/scan')
    await scanReceipt()
    fireEvent.change(await screen.findByRole('combobox', { name: 'Keep them in Price Check for' }), { target: { value: 'st-superc' } })
    fake.state.offline = true
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 3 items' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(manualPrice('h1', 'st-superc', 'Milk 2%')).toBeNull()
    expect(manualPrice('h1', 'st-superc', 'Bananas')).toBeNull()
  })

  it('in French', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    renderApp(receiptFake().services, '/scan')
    fireEvent.click(await screen.findByRole('radio', { name: 'Reçu' }))
    expect(screen.getByRole('note')).toHaveTextContent('Photographiez seulement la liste des articles.')
  })
})

describe('the items bought on a receipt, to compare with its own count (owner request 2026-12-31)', () => {
  const bought = (p: NonNullable<Parameters<typeof proposedItem>[0]>) => proposedItem({ bought: true, location: 'pantry', ...p })
  /** A receipt in two parts: the yogurt line is in both, soup is "(2)", soap isn't food. */
  function twoParts(printed: number | null) {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.aiItems = [
      [
        bought({ name: 'Soupe', canonicalName: 'soup', quantity: 2, unit: 'pcs', units: 2, price: { amount: 1.75, per: 'item' } }),
        bought({ name: 'Pâtes', canonicalName: 'pasta', quantity: 1, unit: 'pcs', units: 1 }),
        bought({ name: 'Yogourt', canonicalName: 'yogurt', location: 'fridge', quantity: 1, unit: 'pcs', units: 1, price: { amount: 4.5, per: 'item' } }),
      ],
      [
        bought({ name: 'Yogourt', canonicalName: 'yogurt', location: 'fridge', quantity: 1, unit: 'pcs', units: 1, price: { amount: 4.5, per: 'item' } }),
        bought({ name: 'Pommes', canonicalName: 'apple', quantity: 900, unit: 'g', units: 1, price: { amount: 3.3, per: 'kg' } }),
      ],
    ]
    fake.state.aiReceipt = [{ others: [], printed: null }, { others: [{ name: 'Savon', units: 1 }], printed }]
    return fake
  }
  async function scanTwo(fake: ReturnType<typeof createFakeServices>) {
    renderApp(fake.services, '/scan?in=receipt')
    fireEvent.change(await screen.findByTestId('camera-input'), { target: { files: [photo(), photo()] } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 2 photos' }))
    await screen.findByRole('heading', { name: 'Detected items' })
    return screen.getByRole('region', { name: /read on this receipt/ })
  }

  it('counts every article (a "(2)" line twice, what isn’t food too, an overlap once) and agrees with the receipt', async () => {
    const count = await scanTwo(twoParts(6))
    // 2 soups, pasta, yogurt (once), apples, soap.
    expect(within(count).getByRole('heading')).toHaveTextContent('6 items read on this receipt')
    expect(count).toHaveTextContent('The receipt says 6 too.')
    expect(count).toHaveTextContent('Not food, left out of the inventory: Savon.')
    // The list still shows each food once, and Confirm saves only food.
    expect(screen.getByRole('button', { name: 'Confirm 4 items' })).toBeInTheDocument()
  })

  it('says when the receipt counts more, so a missing line can be found', async () => {
    const count = await scanTwo(twoParts(7))
    expect(within(count).getByRole('heading')).toHaveTextContent('6 items read on this receipt')
    expect(count).toHaveTextContent('The receipt says 7. A line may be missing or read twice')
  })

  it('without a count printed in the photos, asks to compare with the receipt', async () => {
    const count = await scanTwo(twoParts(null))
    expect(count).toHaveTextContent('Compare it with the number of items printed at the bottom of the receipt.')
  })

  it('no count for photos of a place or of groceries', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.aiItems = [[bought({ name: 'Rice', units: 2 })]]
    renderApp(fake.services, '/scan?in=groceries')
    fireEvent.change(await screen.findByTestId('camera-input'), { target: { files: [photo()] } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 1 photo' }))
    await screen.findByRole('heading', { name: 'Detected items' })
    expect(screen.queryByRole('region', { name: /read on this receipt/ })).not.toBeInTheDocument()
  })

  it('in French', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    const fake = twoParts(7)
    fake.state.aiReceipt[1]!.others = [{ name: 'Savon', units: 2 }]
    renderApp(fake.services, '/scan?in=receipt')
    fireEvent.change(await screen.findByTestId('camera-input'), { target: { files: [photo(), photo()] } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyser 2 photos' }))
    await screen.findByRole('heading', { name: 'Aliments détectés' })
    const count = screen.getByRole('region', { name: /lus sur ce reçu/ })
    expect(within(count).getByRole('heading')).toHaveTextContent('7 articles lus sur ce reçu')
    expect(count).toHaveTextContent('Le reçu en indique 7 aussi.')
    expect(count).toHaveTextContent('Pas des aliments, laissés hors de l’inventaire : Savon (2).')
  })
})

describe('a line cut where two photos of a receipt meet (2027-01-01)', () => {
  it('is listed and counted once, from the photo that shows it whole', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    const bought = (p: NonNullable<Parameters<typeof proposedItem>[0]>) => proposedItem({ bought: true, location: 'fridge', quantity: 1, unit: 'pcs', units: 1, ...p })
    fake.state.aiItems = [
      [bought({ name: 'Cheddar', canonicalName: 'cheddar cheese' }), bought({ name: 'Jus', canonicalName: 'juice', edge: 'bottom' })],
      [bought({ name: 'Jus d’orange', canonicalName: 'juice', price: { amount: 3.99, per: 'item' } }), bought({ name: 'Riz', canonicalName: 'rice' })],
    ]
    fake.state.aiReceipt = [{ others: [{ name: 'Jus', units: 1, edge: 'bottom' }], printed: null }, { others: [], printed: 3 }]
    renderApp(fake.services, '/scan?in=receipt')
    fireEvent.change(await screen.findByTestId('camera-input'), { target: { files: [photo(), photo()] } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 2 photos' }))
    await screen.findByRole('heading', { name: 'Detected items' })
    const list = screen.getByRole('list', { name: 'Detected items' })
    expect(within(list).queryByText('Jus')).not.toBeInTheDocument()
    expect(within(list).getByText('Jus d’orange')).toBeInTheDocument()
    const count = screen.getByRole('region', { name: /read on this receipt/ })
    expect(within(count).getByRole('heading')).toHaveTextContent('3 items read on this receipt')
    expect(count).toHaveTextContent('The receipt says 3 too.')
    expect(count).not.toHaveTextContent('Not food')
    // The photo report and Look again don't name the cut line either: it isn't in the list.
    const report = screen.getByText('What was found in each photo').closest('details')!
    const first = within(within(report).getByRole('heading', { name: /^Photo 1:/ }).closest('li')!)
    expect(within(first.getByRole('list', { name: 'Found in photo 1' })).getAllByRole('listitem').map((l) => l.textContent)).toEqual(['Cheddar'])
    fake.state.aiItems = [[]]
    fireEvent.click(first.getByRole('button', { name: 'Look again at photo 1' }))
    await waitFor(() => expect(fake.state.aiListed.at(-1)).toEqual(['Cheddar']))
  })

  it('stays when the next photo doesn’t hold it: no food read is lost', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    const bought = (p: NonNullable<Parameters<typeof proposedItem>[0]>) => proposedItem({ bought: true, location: 'fridge', quantity: 1, unit: 'pcs', units: 1, ...p })
    fake.state.aiItems = [[bought({ name: 'Cheddar', canonicalName: 'cheddar cheese' }), bought({ name: 'Jus', canonicalName: 'juice', edge: 'bottom' })], [bought({ name: 'Riz', canonicalName: 'rice' })]]
    renderApp(fake.services, '/scan?in=receipt')
    fireEvent.change(await screen.findByTestId('camera-input'), { target: { files: [photo(), photo()] } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 2 photos' }))
    await screen.findByRole('heading', { name: 'Detected items' })
    expect(within(screen.getByRole('list', { name: 'Detected items' })).getByText('Jus')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: /read on this receipt/ })).getByRole('heading')).toHaveTextContent('3 items read on this receipt')
  })
})
