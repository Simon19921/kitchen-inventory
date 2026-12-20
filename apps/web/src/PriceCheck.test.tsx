import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { savedCity } from './lib/grocerypulse'
import { setManualPrice } from './lib/prices'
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
    expect(within(summary).getByText('Cheapest single store: Maxi, $10.28')).toBeInTheDocument()
    expect(within(summary).getByText('Each item where it’s cheapest: $9.78')).toBeInTheDocument()
    expect(within(summary).getByText('Splitting the list saves $0.50.')).toBeInTheDocument()
    expect(within(summary).getByText('1 without a price')).toBeInTheDocument() // IGA: no milk price; Super C has none
    expect(within(summary).getByText('2 without a price')).toBeInTheDocument()

    // A checked item is already bought: not compared.
    expect(screen.queryByRole('region', { name: 'Bread' })).not.toBeInTheDocument()
    const milk = screen.getByRole('region', { name: 'Milk 2%' })
    expect(within(milk).getByRole('button', { name: /^Change the price at Maxi .*\$5\.99 Best price$/ })).toBeInTheDocument()
    expect(within(milk).getByText('4 L · $1.50/L · On sale')).toBeInTheDocument()
    expect(within(milk).getByRole('button', { name: /^Add the price at Super C/ })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Eggs' })).getByRole('button', { name: /^Change the price at IGA .*\$3\.79 Best price$/ })).toBeInTheDocument()

    // Each store's site opens in the browser, to check the flyer.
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
    Reflect.deleteProperty(navigator, 'share')
  })

  it('one store for everything: no plan to show', async () => {
    const fake = withList(line('m', 'Milk 2%'))
    price('st-maxi', 'Milk 2%', 5.99)
    renderApp(fake.services, '/prices')
    await screen.findByText('Cheapest single store: Maxi, $5.99')
    expect(screen.queryByRole('region', { name: 'Where to buy each item' })).not.toBeInTheDocument()
  })

  it('a bigger size that costs less per litre gets its own tag', async () => {
    const fake = withList(line('m', 'Milk 2%'))
    price('st-maxi', 'Milk 2%', 4.29, { size: '2 L' })
    price('st-metro', 'Milk 2%', 6.49, { size: '4 L' })
    renderApp(fake.services, '/prices')
    const milk = await screen.findByRole('region', { name: 'Milk 2%' })
    expect(within(milk).getByRole('button', { name: /^Change the price at Maxi .*Best price$/ })).toBeInTheDocument()
    expect(within(milk).getByRole('button', { name: /^Change the price at Metro .*Best per litre$/ })).toBeInTheDocument()
  })

  it('a sale price is marked as maybe over after a week', async () => {
    const fake = withList(line('m', 'Milk 2%'))
    const at = new Date(Date.now() - 8 * 86_400_000)
    setManualPrice('h1', 'st-maxi', 'Milk 2%', { price: 4.29, size: null, onSale: true }, at)
    setManualPrice('h1', 'st-metro', 'Milk 2%', { price: 6.49, size: null, onSale: false }, at)
    renderApp(fake.services, '/prices')
    const milk = await screen.findByRole('region', { name: 'Milk 2%' })
    expect(within(milk).getByText(/the sale may be over$/)).toBeInTheDocument()
    expect(within(milk).queryByText(/maybe out of date$/)).not.toBeInTheDocument()
  })

  it('types every price at one store on one screen', async () => {
    const fake = withList(line('m', 'Milk 2%'), line('e', 'Eggs'), line('b', 'Bread'))
    price('st-metro', 'Bread', 3.5, { size: '675 g' })
    price('st-metro', 'Eggs', 4.99)
    renderApp(fake.services, '/prices')

    fireEvent.click(await screen.findByRole('button', { name: 'Type the prices at Metro' }))
    const form = screen.getByRole('form', { name: 'Prices at Metro' })
    expect(screen.queryByRole('region', { name: 'Milk 2%' })).not.toBeInTheDocument()
    expect(within(form).getByLabelText('Bread')).toHaveValue('3.50')
    fireEvent.change(within(form).getByLabelText('Milk 2%'), { target: { value: 'abc' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Save the prices' }))
    expect(within(form).getByRole('alert')).toHaveTextContent('Fix the marked prices')
    expect(within(form).getByLabelText('Milk 2%')).toHaveAttribute('aria-invalid', 'true')

    fireEvent.change(within(form).getByLabelText('Milk 2%'), { target: { value: '6,49' } })
    fireEvent.click(within(form).getAllByRole('checkbox', { name: 'On sale' })[0])
    fireEvent.change(within(form).getByLabelText('Eggs'), { target: { value: '' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Save the prices' }))

    const milk = await screen.findByRole('region', { name: 'Milk 2%' })
    expect(within(milk).getByRole('button', { name: /^Change the price at Metro .*\$6\.49/ })).toBeInTheDocument()
    expect(within(milk).getByText('On sale')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Eggs' })).getByRole('button', { name: /^Add the price at Metro/ })).toBeInTheDocument()
    // The size typed before stays.
    expect(within(screen.getByRole('region', { name: 'Bread' })).getByText(/^675 g/)).toBeInTheDocument()
  })

  it('types a price, changes it and removes it; it stays on this phone only', async () => {
    const fake = withList(line('m', 'Milk 2%'))
    renderApp(fake.services, '/prices')
    expect(await screen.findByText('No store has a price for every item yet.')).toBeInTheDocument()

    const milk = screen.getByRole('region', { name: 'Milk 2%' })
    fireEvent.click(within(milk).getByRole('button', { name: /^Add the price at Super C/ }))
    const form = within(milk).getByRole('form', { name: 'Milk 2% at Super C' })
    fireEvent.change(within(form).getByLabelText('Price ($)'), { target: { value: 'cheap' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Save' }))
    expect(within(form).getByText('Enter a price, like 3.99.')).toBeInTheDocument()

    fireEvent.change(within(form).getByLabelText('Price ($)'), { target: { value: '5,49' } })
    fireEvent.change(within(form).getByLabelText('Size (optional)'), { target: { value: '4 L' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Save' }))
    expect(await within(milk).findByRole('button', { name: /^Change the price at Super C .*\$5\.49 Best price$/ })).toBeInTheDocument()
    expect(screen.getByText('Cheapest single store: Super C, $5.49')).toBeInTheDocument()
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

    const source = await screen.findByRole('group', { name: 'Where the prices come from' })
    expect(source).toHaveAttribute('open')
    fireEvent.change(within(source).getByLabelText('City for online prices'), { target: { value: 'montreal' } })
    // Once a city is chosen, the explanation folds to one line so the prices come first.
    expect(source).not.toHaveAttribute('open')
    expect(source.querySelector('summary')).toHaveTextContent('Montréal')
    expect(within(source).getByRole('link', { name: /GroceryPulse/ })).toHaveAttribute('href', 'https://grocerypulse.ca')

    const chicken = await screen.findByRole('region', { name: 'Chicken breasts' })
    expect(await within(chicken).findByRole('button', { name: /^Change the price at Maxi .*\$11\.50.*Best price/ })).toBeInTheDocument()
    expect(within(chicken).getByRole('button', { name: /^Change the price at IGA .*\$13\.00/ })).toBeInTheDocument()
    expect(within(chicken).getAllByText(/^Chain price read on .+ \(GroceryPulse\)$/)).toHaveLength(3)
    const saffron = screen.getByRole('region', { name: 'Saffron' })
    expect(within(saffron).getByRole('button', { name: /^Add the price at Maxi/ })).toBeInTheDocument()
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(savedCity()).toBe('montreal')
  })

  it('marks a price typed more than 14 days ago', async () => {
    const fake = withList(line('e', 'Eggs'))
    setManualPrice('h1', 'st-metro', 'Eggs', { price: 3.99, size: null, onSale: false }, new Date(Date.now() - 20 * 86_400_000))
    renderApp(fake.services, '/prices')
    const eggs = await screen.findByRole('region', { name: 'Eggs' })
    expect(within(eggs).getByText(/^Typed .+, maybe out of date$/)).toBeInTheDocument()
  })

  it('opens from the Home tile and the shopping list; says when the list is empty; in French too', async () => {
    const fake = withList(line('e', 'Eggs'))
    renderApp(fake.services, '/list')
    fireEvent.click(await screen.findByRole('link', { name: 'Compare prices' }))
    expect(await screen.findByRole('heading', { name: 'Price Check' })).toBeInTheDocument()

    await act(() => i18n.changeLanguage('fr-CA'))
    price('st-maxi', 'Eggs', 3.5)
    fireEvent.click(within(await screen.findByRole('region', { name: 'Eggs' })).getByRole('button', { name: /^Ajouter le prix chez Metro/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    await waitFor(() => expect(screen.getByText(/Magasin le moins cher pour tout : Maxi, 3,50/)).toBeInTheDocument())
  })

  it('an empty list points back to it', async () => {
    renderApp(withList(line('x', 'Bread', true)).services, '/prices')
    expect(await screen.findByText(/Your shopping list is empty/)).toBeInTheDocument()
  })
})

describe('More → Stores', () => {
  it('shows the household’s stores; adds, edits and removes one', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    renderApp(fake.services, '/more/stores')
    const list = await screen.findByRole('list', { name: 'Stores' })
    expect(within(list).getAllByRole('button', { name: /^Edit / }).map((b) => b.textContent)).toEqual([
      'Edit Metro 100, rue Principale',
      'Edit Super C No address yet',
      'Edit Maxi No address yet',
      'Edit IGA No address yet',
    ])

    fireEvent.click(within(list).getByRole('button', { name: /^Edit Maxi/ }))
    fireEvent.change(screen.getByLabelText('Address (optional)', { selector: '#store-st-maxi-address' }), { target: { value: '1 rue Test, Sherbrooke' } })
    fireEvent.change(screen.getByLabelText('Website (optional)', { selector: '#store-st-maxi-website' }), { target: { value: 'http://www.maxi.ca' } })
    fireEvent.click(within(list).getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Enter an address that starts with https://.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Website (optional)', { selector: '#store-st-maxi-website' }), { target: { value: 'https://www.maxi.ca' } })
    fireEvent.click(within(list).getByRole('button', { name: 'Save' }))
    expect(await within(list).findByText('1 rue Test, Sherbrooke')).toBeInTheDocument()
    expect(fake.state.stores.find((s) => s.id === 'st-maxi')?.address).toBe('1 rue Test, Sherbrooke')

    fireEvent.change(screen.getByLabelText('Name', { selector: '#store-new-name' }), { target: { value: 'Metro' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add store' }))
    expect(await screen.findByText('There is already a store with this name.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Name', { selector: '#store-new-name' }), { target: { value: 'Avril' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add store' }))
    expect(await within(list).findByRole('button', { name: /^Edit Avril/ })).toBeInTheDocument()

    fireEvent.click(within(list).getByRole('button', { name: 'Remove IGA' }))
    await waitFor(() => expect(within(list).queryByRole('button', { name: /^Edit IGA/ })).not.toBeInTheDocument())
    expect(fake.state.stores.map((s) => s.name)).toEqual(['Metro', 'Super C', 'Maxi', 'Avril'])
    expect(fake.state.stores.find((s) => s.name === 'Avril')?.banner).toBe('other')
  })

  it('a new store’s chain follows its name until picked, and can be changed later', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    renderApp(fake.services, '/more/stores')
    const name = await screen.findByLabelText('Name', { selector: '#store-new-name' })
    const chain = screen.getByLabelText('Chain (for online prices)', { selector: '#store-new-chain' })
    fireEvent.change(name, { target: { value: 'Provigo Laval' } })
    expect(chain).toHaveValue('provigo')
    fireEvent.change(name, { target: { value: 'Tigre Géant' } })
    expect(chain).toHaveValue('gianttiger')
    fireEvent.click(screen.getByRole('button', { name: 'Add store' }))
    await waitFor(() => expect(fake.state.stores.find((s) => s.name === 'Tigre Géant')?.banner).toBe('gianttiger'))

    // Picked by hand: the name no longer changes it.
    fireEvent.change(chain, { target: { value: 'wholesaleclub' } })
    fireEvent.change(name, { target: { value: 'Maxi Est' } })
    expect(chain).toHaveValue('wholesaleclub')

    // An existing store's chain can be changed.
    const list = screen.getByRole('list', { name: 'Stores' })
    fireEvent.click(within(list).getByRole('button', { name: /^Edit Super C/ }))
    fireEvent.change(screen.getByLabelText('Chain (for online prices)', { selector: '#store-st-superc-chain' }), { target: { value: 'voila' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(fake.state.stores.find((s) => s.id === 'st-superc')?.banner).toBe('voila'))
  })
})
