import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { clearMemory } from './lib/memory'
import { manualPrice } from './lib/prices'
import { ServiceError, type FlyerDeal, type Member } from './services/types'
import { createFakeServices } from './test/fakeServices'
import { renderApp } from './test/render'

// jsdom has no canvas: the page preparation is replaced by a stand-in.
vi.mock('./lib/photos', async (orig) => ({
  ...(await orig<typeof import('./lib/photos')>()),
  prepareImage: async () => 'PAGE',
}))

beforeEach(async () => {
  localStorage.clear()
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true })
  await act(() => i18n.changeLanguage('en'))
})

const page = () => new File(['x'], 'flyer.jpg', { type: 'image/jpeg' })
const line = (id: string, name: string, checked = false) => ({ id, name, quantity: null, recipeTitle: null, checked, createdAt: `2026-12-18T00:00:0${id}Z` })
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)
const deal = (o: Partial<FlyerDeal>): FlyerDeal => ({ name: 'x', brand: null, price: 1, per: 'item', size: null, until: inDays(4), listItem: null, ...o })

function flyerFake() {
  const fake = createFakeServices({ signedIn: true, household: true })
  fake.state.shoppingItems = [line('1', 'Butter'), line('2', 'Chicken breasts'), line('3', 'Eggs'), line('4', 'Bread', true)]
  fake.state.aiFlyerDeals = [
    deal({ name: 'Beurre salé', brand: 'Lactantia', price: 4.44, size: '454 g', listItem: 'Butter' }),
    deal({ name: 'Poitrines de poulet', price: 13.21, per: 'kg', listItem: 'Chicken breasts' }),
    deal({ name: 'Œufs gros', price: 3.49, size: '12', until: null, listItem: 'Eggs' }),
    deal({ name: 'Bananes', price: 1.52, per: 'kg' }),
  ]
  return fake
}

async function scan(chain = 'Maxi') {
  fireEvent.click(await screen.findByRole('radio', { name: chain }))
  fireEvent.change(screen.getByTestId('flyer-gallery'), { target: { files: [page(), page()] } })
}

describe('Scan a flyer', () => {
  it('a flyer already over says so, instead of asking for a sharper photo', async () => {
    const fake = flyerFake()
    fake.state.aiFlyerEnded = 2
    const first = renderApp(fake.services, '/prices/flyer')
    await scan()
    // Some deals are over: said beside the others.
    expect(await screen.findByText('2 deals are already over: left out.')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'On your list' })).toBeInTheDocument()
    first.unmount()

    clearMemory()
    fake.state.aiFlyerDeals = []
    renderApp(fake.services, '/prices/flyer')
    await scan()
    expect(await screen.findByText('2 deals are already over: left out.')).toBeInTheDocument()
    expect(screen.queryByText(/sharper photo/)).not.toBeInTheDocument()
  })

  it('two brands for one line: only the cheapest is ticked, by weight when it can be; one at a time', async () => {
    const fake = flyerFake()
    fake.state.aiFlyerDeals = [
      deal({ name: 'Beurre A', price: 4, size: '250 g', listItem: 'Butter' }),
      deal({ name: 'Beurre B', price: 5, size: '454 g', listItem: 'Butter' }),
    ]
    renderApp(fake.services, '/prices/flyer')
    await scan()
    const [a, b] = within(await screen.findByRole('list', { name: 'On your list' })).getAllByRole('checkbox')
    expect(a).not.toBeChecked()
    expect(b).toBeChecked()
    fireEvent.click(a)
    expect(b).not.toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: 'Keep 1 price' }))
    await screen.findByRole('heading', { name: 'Price Check' })
    const maxi = fake.state.stores.find((s) => s.banner === 'maxi')!.id
    expect(manualPrice('h1', maxi, 'Butter')?.price).toBe(4)
  })

  it('reads a flyer page for one chain, and keeps the ticked deals as sale prices until the flyer ends', async () => {
    const fake = flyerFake()
    renderApp(fake.services, '/prices')
    fireEvent.click(await screen.findByRole('button', { name: 'Add or update prices' }))
    fireEvent.click(screen.getByRole('link', { name: /^Scan a flyer/ }))
    expect(await screen.findByRole('heading', { name: 'Scan a flyer' })).toBeInTheDocument()
    // Nothing to read until a chain is picked.
    expect(screen.getByRole('button', { name: 'Choose screenshots' })).toBeDisabled()
    await scan()

    // The pages and the list still to buy (not what is ticked off) went to the AI.
    expect(await screen.findByRole('heading', { name: 'Flyer: Maxi' })).toBeInTheDocument()
    expect(fake.state.aiFlyerCalls).toEqual([{ pages: ['PAGE', 'PAGE'], list: ['Butter', 'Chicken breasts', 'Eggs'] }])

    const list = screen.getByRole('list', { name: 'On your list' })
    const butter = within(list).getByRole('checkbox', { name: /^Butter/ })
    expect(butter).toBeChecked()
    expect(butter.closest('label')).toHaveTextContent('Beurre salé (Lactantia) · 454 g · $4.44')
    expect(within(list).getByRole('checkbox', { name: /^Chicken breasts/ }).closest('label')).toHaveTextContent('$13.21/kg')
    expect(within(list).getByRole('checkbox', { name: /^Eggs/ }).closest('label')).toHaveTextContent('End date not shown')
    expect(screen.getByText('1 other deal on this page')).toBeInTheDocument()

    fireEvent.click(within(list).getByRole('checkbox', { name: /^Eggs/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Keep 2 prices' }))

    expect(await screen.findByRole('heading', { name: 'Price Check' })).toBeInTheDocument()
    const maxi = fake.state.stores.find((s) => s.banner === 'maxi')!.id
    expect(manualPrice('h1', maxi, 'Butter')).toMatchObject({ price: 4.44, size: '454 g', onSale: true, from: 'flyer', until: inDays(4) })
    expect(manualPrice('h1', maxi, 'Chicken breasts')).toMatchObject({ price: 13.21, size: '1 kg', onSale: true })
    expect(manualPrice('h1', maxi, 'Eggs')).toBeNull()
    const row = await screen.findByRole('region', { name: 'Butter' })
    fireEvent.click(within(row).getByRole('button', { name: /^Butter/ }))
    expect(await within(row).findByRole('button', { name: /^Change the price at Maxi/ })).toHaveTextContent(/Flyer price until /)
  })

  it('says so when no deal is on the list, and offers another page', async () => {
    const fake = flyerFake()
    fake.state.aiFlyerDeals = [deal({ name: 'Bananes', price: 1.52, per: 'kg' })]
    renderApp(fake.services, '/prices/flyer')
    await scan('Super C')
    expect(await screen.findByText('None of these deals is on your shopping list.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Keep/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Scan another page' }))
    expect(await screen.findByRole('radio', { name: 'Super C' })).toBeChecked()
  })

  it('shows the AI’s refusal and keeps the chain picked', async () => {
    const fake = flyerFake()
    fake.state.aiError = new ServiceError('household_limit')
    renderApp(fake.services, '/prices/flyer')
    await scan()
    expect(await screen.findByRole('alert')).toHaveTextContent('used today')
    expect(screen.getByRole('radio', { name: 'Maxi' })).toBeChecked()
  })

  it('a very long list is cut to what one reading takes, instead of failing', async () => {
    const fake = flyerFake()
    fake.state.shoppingItems = Array.from({ length: 130 }, (_, i) => line(`l${i}`, `Food ${i}`))
    renderApp(fake.services, '/prices/flyer')
    await scan()
    await waitFor(() => expect(fake.state.aiFlyerCalls).toHaveLength(1))
    expect(fake.state.aiFlyerCalls[0].list).toHaveLength(100)
  })

  it('needs a connection and a level that can change the inventory', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })
    renderApp(flyerFake().services, '/prices/flyer')
    expect(await screen.findByRole('status')).toHaveTextContent('You are offline')
    expect(screen.getByRole('button', { name: 'Take a photo' })).toBeDisabled()
  })

  it('a “recipes and list” member sees no flyer scan in Price Check', async () => {
    const alex: Member = { userId: 'u2', displayName: 'Alex', role: 'owner' }
    const fake = createFakeServices({ signedIn: true, household: true, myRole: 'recipes', otherMembers: [alex] })
    fake.state.shoppingItems = [line('1', 'Butter')]
    renderApp(fake.services, '/prices')
    expect(await screen.findByRole('heading', { name: 'Price Check' })).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: 'Add or update prices' }))
    expect(screen.queryByRole('link', { name: /^Scan a flyer/ })).not.toBeInTheDocument()
  })

  it('in French', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    renderApp(flyerFake().services, '/prices/flyer')
    expect(await screen.findByRole('heading', { name: 'Numériser une circulaire' })).toBeInTheDocument()
    await scan('Maxi')
    expect(await screen.findByRole('heading', { name: 'Circulaire\u00a0: Maxi' })).toBeInTheDocument()
    expect(screen.getByText('1 autre rabais sur cette page')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Garder 3 prix' })).toBeInTheDocument()
  })
})
