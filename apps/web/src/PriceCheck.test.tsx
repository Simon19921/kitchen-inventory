import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { saveCity, savedCity } from './lib/grocerypulse'
import { manualPrice, priceHistory, setManualPrice, upcomingFlyer } from './lib/prices'
import type { ShoppingItem } from './services/types'
import { createFakeServices } from './test/fakeServices'
import { renderApp } from './test/render'

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})
afterEach(() => vi.unstubAllGlobals())

const line = (id: string, name: string, checked = false): ShoppingItem => ({ id, name, quantity: null, recipeTitle: null, checked, createdAt: `2026-12-18T00:00:0${id.length}Z` })
const withList = (...items: ShoppingItem[]) => {
  const fake = createFakeServices({ signedIn: true, household: true })
  fake.state.shoppingItems = items
  return fake
}
const price = (store: string, item: string, value: number, extra: { size?: string; onSale?: boolean } = {}) =>
  setManualPrice('h1', store, item, { price: value, size: extra.size ?? null, onSale: extra.onSale ?? false })

/** Each item is one closed row: opens it and returns its region. */
async function openItem(name: string) {
  const region = await screen.findByRole('region', { name })
  const row = within(region).getByRole('button', { name: new RegExp(`^${name}`) })
  if (row.getAttribute('aria-expanded') === 'false') fireEvent.click(row)
  return region
}
/** A store's line in the Summary. */
const total = (store: string) => within(screen.getByRole('list', { name: 'Total by store' })).getByText(store).closest('li')!

describe('Price Check', () => {
  it('compares typed prices: best price per item, totals, the cheapest store and the saving from splitting', async () => {
    const fake = withList(line('m', 'Milk 2%'), line('e', 'Eggs'), line('x', 'Bread', true))
    price('st-metro', 'Milk 2%', 6.49, { size: '4 L' })
    price('st-maxi', 'Milk 2%', 5.99, { size: '4 L', onSale: true })
    price('st-metro', 'Eggs', 3.99)
    price('st-maxi', 'Eggs', 4.29)
    price('st-iga', 'Eggs', 3.79)
    renderApp(fake.services, '/prices')

    const summary = await screen.findByRole('region', { name: 'Summary' })
    expect(total('Maxi')).toHaveTextContent('Maxi Cheapest $10.28')
    expect(within(summary).getAllByText('Cheapest')).toHaveLength(1)
    expect(within(summary).getByText('Each item where it’s cheapest: $9.78')).toBeInTheDocument()
    expect(within(summary).getByText('Splitting the list saves $0.50.')).toBeInTheDocument()
    expect(within(summary).getByText('1 without a price')).toBeInTheDocument() // IGA: no milk price; Super C has none
    expect(within(summary).getByText('2 without a price')).toBeInTheDocument()

    // A checked item is already bought: not compared.
    expect(screen.queryByRole('region', { name: 'Bread' })).not.toBeInTheDocument()
    // One closed row per item, with its best price.
    expect(screen.queryByRole('button', { name: /^Change the price/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Milk 2% $5.99 at Maxi' })).toHaveAttribute('aria-expanded', 'false')
    const milk = await openItem('Milk 2%')
    await openItem('Eggs')
    expect(within(milk).getByRole('button', { name: /^Change the price at Maxi .*\$5\.99 Best price$/ })).toBeInTheDocument()
    expect(within(milk).getByText('4 L · $1.50/L · On sale')).toBeInTheDocument()
    expect(within(milk).getByRole('button', { name: /^Add the price at Super C/ })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Eggs' })).getByRole('button', { name: /^Change the price at IGA .*\$3\.79 Best price$/ })).toBeInTheDocument()

    // Each store's site opens in the browser, to check the flyer.
    fireEvent.click(screen.getByRole('button', { name: 'Add or update prices' }))
    expect(screen.getByRole('link', { name: 'Metro website (opens in your browser)' })).toHaveAttribute('href', 'https://www.metro.ca')
  })

  it('lists where to buy each item, store by store, and shares it', async () => {
    const shared: string[] = []
    Object.defineProperty(navigator, 'share', { configurable: true, value: async (d: ShareData) => void shared.push(d.text ?? '') })
    const fake = withList(line('m', 'Milk 2%'), line('e', 'Eggs'), line('s', 'Salt'))
    price('st-maxi', 'Milk 2%', 5.99)
    price('st-metro', 'Milk 2%', 6.49)
    price('st-iga', 'Eggs', 3.79)
    price('st-metro', 'Eggs', 3.99)
    renderApp(fake.services, '/prices')

    const plan = await screen.findByRole('region', { name: 'Where to buy each item' })
    expect(within(plan).getByRole('heading', { name: 'Maxi 1 item, $5.99' })).toBeInTheDocument()
    expect(within(plan).getByRole('heading', { name: 'IGA 1 item, $3.79' })).toBeInTheDocument()
    expect(within(plan).getByText('No price yet: Salt')).toBeInTheDocument()
    fireEvent.click(within(plan).getByRole('button', { name: 'Share the plan' }))
    await waitFor(() => expect(shared).toHaveLength(1))
    expect(shared[0]).toContain('Maxi ($5.99)\n- Milk 2%: $5.99')
    expect(shared[0]).toContain('IGA ($3.79)\n- Eggs: $3.79')
    // Typed prices only: no estimate mark or GroceryPulse credit.
    expect(shared[0]).not.toContain('GroceryPulse')
    Reflect.deleteProperty(navigator, 'share')
  })

  it('one store for everything: no plan to show', async () => {
    const fake = withList(line('m', 'Milk 2%'))
    price('st-maxi', 'Milk 2%', 5.99)
    renderApp(fake.services, '/prices')
    await screen.findByRole('button', { name: 'Milk 2% $5.99 at Maxi' })
    expect(total('Maxi')).toHaveTextContent('Cheapest $5.99')
    // Splitting saves nothing: nothing is said about it.
    expect(screen.queryByText(/Splitting the list|Each item where/)).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Where to buy each item' })).not.toBeInTheDocument()
  })

  it('a bigger size that costs less per litre gets its own tag', async () => {
    const fake = withList(line('m', 'Milk 2%'))
    price('st-maxi', 'Milk 2%', 4.29, { size: '2 L' })
    price('st-metro', 'Milk 2%', 6.49, { size: '4 L' })
    renderApp(fake.services, '/prices')
    const milk = await openItem('Milk 2%')
    expect(within(milk).getByRole('button', { name: /^Change the price at Maxi .*Best price$/ })).toBeInTheDocument()
    expect(within(milk).getByRole('button', { name: /^Change the price at Metro .*Best per litre$/ })).toBeInTheDocument()
  })

  it('a sale price is marked as maybe over after a week', async () => {
    const fake = withList(line('m', 'Milk 2%'))
    const at = new Date(Date.now() - 8 * 86_400_000)
    setManualPrice('h1', 'st-maxi', 'Milk 2%', { price: 4.29, size: null, onSale: true }, at)
    setManualPrice('h1', 'st-metro', 'Milk 2%', { price: 6.49, size: null, onSale: false }, at)
    renderApp(fake.services, '/prices')
    const milk = await openItem('Milk 2%')
    expect(within(milk).getByText(/the sale may be over$/)).toBeInTheDocument()
    expect(within(milk).queryByText(/maybe out of date$/)).not.toBeInTheDocument()
    // Shown, but it doesn't win: the old sale may be over.
    expect(within(milk).getByRole('button', { name: /^Change the price at Metro .*Best price$/ })).toBeInTheDocument()
    expect(within(milk).getByRole('button', { name: /^Change the price at Maxi .*\$4\.29$/ })).toBeInTheDocument()
    expect(total('Metro')).toHaveTextContent('Cheapest $6.49')
    expect(total('Maxi')).toHaveTextContent('1 without a price')
  })

  it('an item with only an old sale says so before it is opened', async () => {
    const fake = withList(line('m', 'Milk 2%'))
    setManualPrice('h1', 'st-maxi', 'Milk 2%', { price: 4.29, size: null, onSale: true }, new Date(Date.now() - 8 * 86_400_000))
    renderApp(fake.services, '/prices')
    expect(await screen.findByText('$4.29 at Maxi, the sale may be over')).toBeInTheDocument()
  })

  it('types every price at one store on one screen', async () => {
    const fake = withList(line('m', 'Milk 2%'), line('e', 'Eggs'), line('b', 'Bread'))
    price('st-metro', 'Bread', 3.5, { size: '675 g' })
    price('st-metro', 'Eggs', 4.99)
    renderApp(fake.services, '/prices')

    fireEvent.click(await screen.findByRole('button', { name: 'Add or update prices' }))
    fireEvent.click(screen.getByRole('button', { name: 'Type the prices at Metro' }))
    const form = screen.getByRole('form', { name: 'Prices at Metro' })
    expect(screen.queryByRole('region', { name: 'Milk 2%' })).not.toBeInTheDocument()
    expect(within(form).getByLabelText('Bread')).toHaveValue('3.50')
    fireEvent.change(within(form).getByLabelText('Milk 2%'), { target: { value: 'abc' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Save the prices' }))
    expect(within(form).getByRole('alert')).toHaveTextContent('Fix the marked prices')
    expect(within(form).getByLabelText('Milk 2%')).toHaveAttribute('aria-invalid', 'true')

    fireEvent.change(within(form).getByLabelText('Milk 2%'), { target: { value: '6,49' } })
    fireEvent.click(within(form).getAllByRole('checkbox', { name: 'On sale' })[2])
    fireEvent.change(within(form).getByLabelText('Eggs'), { target: { value: '' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Save the prices' }))

    const milk = await openItem('Milk 2%')
    await openItem('Eggs')
    await openItem('Bread')
    expect(within(milk).getByRole('button', { name: /^Change the price at Metro .*\$6\.49/ })).toBeInTheDocument()
    expect(within(milk).getByText('On sale')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Eggs' })).getByRole('button', { name: /^Add the price at Metro/ })).toBeInTheDocument()
    // The size typed before stays.
    expect(within(screen.getByRole('region', { name: 'Bread' })).getByText(/^675 g/)).toBeInTheDocument()
  })

  it('a price changed on the store’s screen forgets the old size; the sale tick alone keeps it', async () => {
    const fake = withList(line('m', 'Milk 2%'), line('b', 'Bread'))
    price('st-metro', 'Milk 2%', 6.49, { size: '4 L' })
    price('st-metro', 'Bread', 3.5, { size: '675 g' })
    renderApp(fake.services, '/prices')

    fireEvent.click(await screen.findByRole('button', { name: 'Add or update prices' }))
    fireEvent.click(screen.getByRole('button', { name: 'Type the prices at Metro' }))
    const form = within(screen.getByRole('form', { name: 'Prices at Metro' }))
    fireEvent.change(form.getByLabelText('Milk 2%'), { target: { value: '3,29' } })
    fireEvent.click(within(form.getByLabelText('Bread').closest('li')!).getByRole('checkbox', { name: 'On sale' }))
    fireEvent.click(form.getByRole('button', { name: 'Save the prices' }))

    expect(manualPrice('h1', 'st-metro', 'Milk 2%')).toMatchObject({ price: 3.29, size: null })
    expect(manualPrice('h1', 'st-metro', 'Bread')).toMatchObject({ price: 3.5, size: '675 g', onSale: true })
  })

  it('types a price, changes it and removes it; it stays on this phone only', async () => {
    const fake = withList(line('m', 'Milk 2%'))
    renderApp(fake.services, '/prices')
    expect(await screen.findByText('No store has a price for every item yet.')).toBeInTheDocument()

    const milk = await openItem('Milk 2%')
    fireEvent.click(within(milk).getByRole('button', { name: /^Add the price at Super C/ }))
    const form = within(milk).getByRole('form', { name: 'Milk 2% at Super C' })
    fireEvent.change(within(form).getByLabelText('Price ($)'), { target: { value: 'cheap' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Save' }))
    expect(within(form).getByText('Enter a price, like 3.99.')).toBeInTheDocument()

    fireEvent.change(within(form).getByLabelText('Price ($)'), { target: { value: '5,49' } })
    fireEvent.change(within(form).getByLabelText('Size (optional)'), { target: { value: '4 L' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Save' }))
    expect(await within(milk).findByRole('button', { name: /^Change the price at Super C .*\$5\.49 Best price$/ })).toBeInTheDocument()
    expect(total('Super C')).toHaveTextContent('Cheapest $5.49')
    expect(JSON.stringify(fake.state)).not.toContain('5.49') // never sent to the household's server

    fireEvent.click(within(milk).getByRole('button', { name: /^Change the price at Super C/ }))
    fireEvent.click(within(milk).getByRole('button', { name: 'Remove the price' }))
    expect(await within(milk).findByRole('button', { name: /^Add the price at Super C/ })).toBeInTheDocument()
    expect(screen.getByText('No store has a price for every item yet.')).toBeInTheDocument()
  })

  it('with a city chosen, shows the chain prices read by GroceryPulse; a typed price still wins', async () => {
    const fetcher = vi.fn(async (url: string) => {
      expect(url).toBe('https://grocerypulse.ca/api/shopper/compare?city=montreal&items=7')
      const row = (key: string, price: number) => ({
        key, totalCad: price, pricedItemIds: [7], onSaleItemIds: key === 'maxi' ? [7] : [],
        itemObservationDates: [{ itemId: 7, observedAt: '2026-12-17' }], storeLinks: [{ itemId: 7, url: `https://www.${key}.ca/p/7` }],
      })
      return { ok: true, json: async () => ({ stores: [row('metro', 14.99), row('maxi', 11.5), row('superc', 12.25)] }) } as Response
    })
    vi.stubGlobal('fetch', fetcher)
    price('st-iga', 'Chicken breasts', 13)
    const fake = withList(line('c', 'Chicken breasts'), line('s', 'Saffron'))
    renderApp(fake.services, '/prices')

    // No city yet: the choice is in view, the long note folded.
    const source = await screen.findByRole('region', { name: 'Where the prices come from' })
    const note = source.querySelector('details')!
    expect(note).not.toHaveAttribute('open')
    const select = within(source).getByLabelText('City for online prices')
    expect(note).not.toContainElement(select)
    fireEvent.change(select, { target: { value: 'montreal' } })
    expect(within(source).getByRole('link', { name: /GroceryPulse/ })).toHaveAttribute('href', 'https://grocerypulse.ca')

    const chicken = await openItem('Chicken breasts')
    expect(await within(chicken).findByRole('button', { name: /^Change the price at Maxi .*\$11\.50.*Best price/ })).toBeInTheDocument()
    expect(within(chicken).getByRole('button', { name: /^Change the price at IGA .*\$13\.00/ })).toBeInTheDocument()
    expect(within(chicken).getAllByText(/^City estimate for the chain, read on .+ \(GroceryPulse\)$/)).toHaveLength(3)
    // GroceryPulse's prices are called estimates where the totals are, with a link to it.
    const summary = screen.getByRole('region', { name: 'Summary' })
    expect(within(summary).getByText(/^Online prices are city-level estimates/)).toBeInTheDocument()
    expect(within(summary).getByRole('link', { name: 'GroceryPulse.ca' })).toHaveAttribute('href', 'https://grocerypulse.ca')
    const saffron = await openItem('Saffron')
    expect(within(saffron).getByRole('button', { name: /^Add the price at Maxi/ })).toBeInTheDocument()
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(savedCity()).toBe('montreal')
  })

  it('estimates a missing price at a store GroceryPulse doesn’t follow, from that store’s own prices (2026-12-21)', async () => {
    // GroceryPulse prices Maxi only; this phone has regular Super C prices for milk, butter and eggs.
    const maxi: Record<number, number> = { 1: 5.49, 2: 4.79, 3: 3.79, 7: 11.5 }
    const fetcher = vi.fn(async (url: string) => {
      const id = Number(new URL(url).searchParams.get('items'))
      const rows = maxi[id] ? [{ key: 'maxi', totalCad: maxi[id], pricedItemIds: [id], onSaleItemIds: [], itemObservationDates: [{ itemId: id, observedAt: '2026-12-20' }], storeLinks: [] }] : []
      return { ok: true, json: async () => ({ stores: rows }) } as Response
    })
    vi.stubGlobal('fetch', fetcher)
    saveCity('montreal')
    price('st-superc', 'Milk', 5.2)
    price('st-superc', 'Butter', 4.5)
    price('st-superc', 'Eggs', 3.6)
    const fake = withList(line('c', 'Chicken breasts'))
    renderApp(fake.services, '/prices')

    const chicken = await openItem('Chicken breasts')
    // 5.20/5.49, 4.50/4.79 and 3.60/3.79 agree: Super C runs about 5 % under Maxi; 11.50 × 0.947 = 10.89.
    const superC = await within(chicken).findByRole('button', { name: /^Add the price at Super C .*≈ \$10\.89/ })
    expect(within(superC).getByText('Estimate: your prices here run about 5 % under Maxi’s (3 foods compared)')).toBeInTheDocument()
    // Metro has no prices of its own on this phone: nothing to estimate from.
    expect(within(chicken).getByRole('button', { name: /^Add the price at Metro .*No price/ })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Summary' })).getByText(/^≈ Estimated from/)).toBeInTheDocument()
  })

  it('marks an estimated price with ≈ in the plan too', async () => {
    const maxi: Record<number, number> = { 1: 5.49, 2: 4.79, 3: 3.79, 7: 11.5 }
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const id = Number(new URL(url).searchParams.get('items'))
      const rows = maxi[id] ? [{ key: 'maxi', totalCad: maxi[id], pricedItemIds: [id], onSaleItemIds: [], itemObservationDates: [{ itemId: id, observedAt: '2026-12-20' }], storeLinks: [] }] : []
      return { ok: true, json: async () => ({ stores: rows }) } as Response
    }))
    saveCity('montreal')
    price('st-superc', 'Milk', 5.2)
    price('st-superc', 'Butter', 4.5)
    price('st-superc', 'Eggs', 3.6)
    price('st-iga', 'Saffron', 8)
    renderApp(withList(line('c', 'Chicken breasts'), line('s', 'Saffron')).services, '/prices')
    const plan = await screen.findByRole('region', { name: 'Where to buy each item' })
    expect(within(plan).getByText('≈ $10.89')).toBeInTheDocument()
    expect(within(plan).getByText('$8.00')).toBeInTheDocument()
  })

  it('makes no estimate when the store’s prices don’t follow the chain’s', async () => {
    const maxi: Record<number, number> = { 1: 5.49, 2: 4.79, 3: 3.79, 7: 11.5 }
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const id = Number(new URL(url).searchParams.get('items'))
      const rows = maxi[id] ? [{ key: 'maxi', totalCad: maxi[id], pricedItemIds: [id], onSaleItemIds: [], itemObservationDates: [{ itemId: id, observedAt: '2026-12-20' }], storeLinks: [] }] : []
      return { ok: true, json: async () => ({ stores: rows }) } as Response
    }))
    saveCity('montreal')
    // Milk much cheaper, butter much dearer: the foods don't agree.
    price('st-superc', 'Milk', 3.5)
    price('st-superc', 'Butter', 6.9)
    price('st-superc', 'Eggs', 3.6)
    renderApp(withList(line('c', 'Chicken breasts')).services, '/prices')
    const chicken = await openItem('Chicken breasts')
    await within(chicken).findByRole('button', { name: /^Change the price at Maxi/ })
    await act(() => new Promise((r) => setTimeout(r, 50)))
    expect(within(chicken).getByRole('button', { name: /^Add the price at Super C .*No price/ })).toBeInTheDocument()
  })

  it('marks a price typed more than 14 days ago', async () => {
    const fake = withList(line('e', 'Eggs'))
    setManualPrice('h1', 'st-metro', 'Eggs', { price: 3.99, size: null, onSale: false }, new Date(Date.now() - 20 * 86_400_000))
    renderApp(fake.services, '/prices')
    const eggs = await openItem('Eggs')
    expect(within(eggs).getByText(/^Typed .+, maybe out of date$/)).toBeInTheDocument()
  })

  it('opens from the top of the shopping list; says when the list is empty; in French too', async () => {
    const fake = withList(line('e', 'Eggs'))
    renderApp(fake.services, '/list')
    fireEvent.click(await screen.findByRole('link', { name: 'Compare prices' }))
    expect(await screen.findByRole('heading', { name: 'Price Check' })).toBeInTheDocument()

    await act(() => i18n.changeLanguage('fr-CA'))
    price('st-maxi', 'Eggs', 3.5)
    fireEvent.click(within(await openItem('Eggs')).getByRole('button', { name: /^Ajouter le prix chez Metro/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    await waitFor(() => expect(screen.getByRole('list', { name: 'Total par magasin' })).toHaveTextContent(/Maxi Le moins cher 3,50/))
  })

  it('shows the usual price, the saving and the last price paid, from this phone’s history', async () => {
    const fake = withList(line('e', 'Eggs'))
    const ago = (days: number) => new Date(Date.now() - days * 86_400_000)
    setManualPrice('h1', 'st-metro', 'Eggs', { price: 4.49, size: null, onSale: false }, ago(21))
    setManualPrice('h1', 'st-metro', 'Eggs', { price: 4.29, size: null, onSale: false }, ago(14))
    setManualPrice('h1', 'st-metro', 'Eggs', { price: 4.99, size: null, onSale: false, from: 'receipt' }, ago(7))
    setManualPrice('h1', 'st-metro', 'Eggs', { price: 3.49, size: null, onSale: true })
    renderApp(fake.services, '/prices')
    const metro = await within(await openItem('Eggs')).findByRole('button', { name: /^Change the price at Metro/ })
    expect(metro).toHaveTextContent('22% less than usual ($4.49)')
    expect(metro).toHaveTextContent(/Last paid \$4\.99 on /)
  })

  it('says where a kept price came from: a receipt, or a flyer until its last day', async () => {
    const fake = withList(line('e', 'Eggs'), line('b', 'Butter'))
    setManualPrice('h1', 'st-metro', 'Eggs', { price: 4.99, size: null, onSale: false, from: 'receipt' })
    const until = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10)
    setManualPrice('h1', 'st-maxi', 'Butter', { price: 4.44, size: '454 g', onSale: true, from: 'flyer', until })
    renderApp(fake.services, '/prices')
    expect(await within(await openItem('Eggs')).findByRole('button', { name: /^Change the price at Metro/ })).toHaveTextContent(/From a receipt, /)
    expect(within(await openItem('Butter')).getByRole('button', { name: /^Change the price at Maxi/ })).toHaveTextContent(/Flyer price until /)
  })

  it('saving a flyer price unchanged keeps it a flyer price, and the usual price comes back after it', async () => {
    const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10)
    const fake = withList(line('b', 'Butter'))
    price('st-maxi', 'Butter', 6.99, { size: '454 g' })
    setManualPrice('h1', 'st-maxi', 'Butter', { price: 4.44, size: null, onSale: true, from: 'flyer', until: day(3), startsOn: day(-2) })
    const before = manualPrice('h1', 'st-maxi', 'Butter')!
    renderApp(fake.services, '/prices')
    const butter = await openItem('Butter')
    fireEvent.click(within(butter).getByRole('button', { name: /^Change the price at Maxi/ }))
    fireEvent.change(within(butter).getByLabelText('Size (optional)'), { target: { value: '454 g' } })
    fireEvent.click(within(butter).getByRole('button', { name: 'Save' }))
    expect(manualPrice('h1', 'st-maxi', 'Butter')).toEqual({ ...before, size: '454 g' })
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 6 * 86_400_000 })
    expect(manualPrice('h1', 'st-maxi', 'Butter')).toMatchObject({ price: 6.99, size: '454 g', onSale: false })
    vi.useRealTimers()
  })

  it('saving a flyer price unchanged keeps the next flyer waiting, even when they overlap', async () => {
    const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10)
    const fake = withList(line('b', 'Butter'))
    setManualPrice('h1', 'st-maxi', 'Butter', { price: 4.44, size: null, onSale: true, from: 'flyer', until: day(4) })
    setManualPrice('h1', 'st-maxi', 'Butter', { price: 3.99, size: null, onSale: true, from: 'flyer', until: day(9), startsOn: day(3) })
    renderApp(fake.services, '/prices')
    const butter = await openItem('Butter')
    fireEvent.click(within(butter).getByRole('button', { name: /^Change the price at Maxi/ }))
    fireEvent.click(within(butter).getByRole('button', { name: 'Save' }))
    expect(upcomingFlyer('h1', 'st-maxi', 'Butter')).toBe(day(3))
    expect(manualPrice('h1', 'st-maxi', 'Butter')).toMatchObject({ price: 4.44, from: 'flyer', until: day(4) })
  })

  it('an old flyer or receipt price saved unchanged was checked: typed today, and compared again', async () => {
    const ago = (days: number) => new Date(Date.now() - days * 86_400_000)
    const fake = withList(line('b', 'Butter'), line('e', 'Eggs'))
    setManualPrice('h1', 'st-metro', 'Butter', { price: 4.44, size: null, onSale: true, from: 'flyer' }, ago(9))
    setManualPrice('h1', 'st-metro', 'Eggs', { price: 4.99, size: null, onSale: false, from: 'receipt' }, ago(40))
    renderApp(fake.services, '/prices')
    for (const name of ['Butter', 'Eggs']) {
      const item = await openItem(name)
      fireEvent.click(within(item).getByRole('button', { name: /^Change the price at Metro/ }))
      fireEvent.click(within(item).getByRole('button', { name: 'Save' }))
      const now = manualPrice('h1', 'st-metro', name)!
      expect(now.from).toBe('typed')
      expect(Date.now() - Date.parse(now.at)).toBeLessThan(60_000)
    }
  })

  it('a size added to a receipt price reaches its history: the usual price needs it', async () => {
    const ago = (days: number) => new Date(Date.now() - days * 86_400_000)
    const fake = withList(line('b', 'Butter'))
    setManualPrice('h1', 'st-metro', 'Butter', { price: 4.99, size: null, onSale: false, from: 'receipt' }, ago(5))
    renderApp(fake.services, '/prices')
    const butter = await openItem('Butter')
    fireEvent.click(within(butter).getByRole('button', { name: /^Change the price at Metro/ }))
    fireEvent.change(within(butter).getByLabelText('Size (optional)'), { target: { value: '454 g' } })
    fireEvent.click(within(butter).getByRole('button', { name: 'Save' }))
    expect(priceHistory('h1', 'st-metro', 'Butter')).toMatchObject([{ price: 4.99, size: '454 g', from: 'receipt' }])
  })

  it('saving a receipt price unchanged keeps it from the receipt, on the day it was paid; a new price is typed', async () => {
    const fake = withList(line('e', 'Eggs'))
    setManualPrice('h1', 'st-metro', 'Eggs', { price: 4.99, size: null, onSale: false, from: 'receipt' }, new Date(Date.now() - 5 * 86_400_000))
    const before = manualPrice('h1', 'st-metro', 'Eggs')!
    renderApp(fake.services, '/prices')
    const eggs = await openItem('Eggs')
    const save = (value?: string) => {
      fireEvent.click(within(eggs).getByRole('button', { name: /^Change the price at Metro/ }))
      if (value) fireEvent.change(within(eggs).getByLabelText('Price ($)'), { target: { value } })
      fireEvent.click(within(eggs).getByRole('button', { name: 'Save' }))
    }
    save()
    expect(manualPrice('h1', 'st-metro', 'Eggs')).toEqual(before)
    expect(within(eggs).getByRole('button', { name: /^Change the price at Metro/ })).toHaveTextContent(/From a receipt, /)
    save('5.29')
    expect(manualPrice('h1', 'st-metro', 'Eggs')).toMatchObject({ price: 5.29, from: 'typed' })
    await waitFor(() => expect(within(eggs).getByRole('button', { name: /^Change the price at Metro/ })).toHaveTextContent(/Last paid \$4\.99 on /))
  })

  it('an empty list points back to it', async () => {
    renderApp(withList(line('x', 'Bread', true)).services, '/prices')
    expect(await screen.findByText(/Your shopping list is empty/)).toBeInTheDocument()
  })
})

describe('More → Stores', () => {
  it('ticks the chains to compare: the list follows the ticks, a chain can be added back', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    renderApp(fake.services, '/more/stores')
    const list = await screen.findByRole('list', { name: 'Stores' })
    const boxes = within(list).getAllByRole('checkbox')
    // Every chain the app has prices for, in a fixed order; the household's start ticked.
    expect(boxes.map((b) => b.closest('label')?.querySelector('.font-medium')?.textContent)).toEqual([
      'Metro', 'Super C', 'Maxi', 'IGA', 'Provigo', 'Giant Tiger', 'Wholesale Club', 'Voilà (online IGA)',
    ])
    expect(boxes.map((b) => (b as HTMLInputElement).checked)).toEqual([true, true, true, true, false, false, false, false])
    expect(within(list).getByRole('checkbox', { name: /^Metro/ })).toHaveAccessibleDescription('No online prices for now')
    expect(within(list).getByRole('checkbox', { name: /^Provigo/ })).toHaveAccessibleDescription('Online prices too (GroceryPulse)')
    // No addresses or websites to type.
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()

    fireEvent.click(within(list).getByRole('checkbox', { name: /^IGA/ }))
    await waitFor(() => expect(fake.state.stores.map((s) => s.banner)).toEqual(['metro', 'superc', 'maxi']))
    expect(within(list).getByRole('checkbox', { name: /^IGA/ })).not.toBeChecked()

    fireEvent.click(within(list).getByRole('checkbox', { name: /^Giant Tiger/ }))
    await waitFor(() => expect(within(list).getByRole('checkbox', { name: /^Giant Tiger/ })).toBeChecked())
    expect(fake.state.stores.find((s) => s.banner === 'gianttiger')).toMatchObject({ name: 'Giant Tiger', website: 'https://www.gianttiger.com' })
  })

  it('names the chains in French', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    await act(() => i18n.changeLanguage('fr-CA'))
    renderApp(fake.services, '/more/stores')
    const list = await screen.findByRole('list', { name: 'Magasins' })
    expect(within(list).getByRole('checkbox', { name: /^Tigre Géant/ })).not.toBeChecked()
    expect(within(list).getByRole('checkbox', { name: /^Club Entrepôt/ })).toBeInTheDocument()
  })

  it('offline, the ticks can’t change', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    renderApp(fake.services, '/more/stores')
    const list = await screen.findByRole('list', { name: 'Stores' })
    await act(async () => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
      window.dispatchEvent(new Event('offline'))
    })
    expect(within(list).getByRole('checkbox', { name: /^Maxi/ })).toBeDisabled()
    await act(async () => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: true })
      window.dispatchEvent(new Event('online'))
    })
  })
})
