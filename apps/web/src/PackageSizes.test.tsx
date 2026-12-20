import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { commonSizes, openFoodFacts, sameSize } from './lib/barcode'
import { needsSizeCheck, resetSizeSearches, searchSizes } from './state/packageSizes'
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
  resetSizeSearches()
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true })
  await act(() => i18n.changeLanguage('en'))
  URL.createObjectURL = vi.fn(() => 'blob:photo')
  URL.revokeObjectURL = vi.fn()
})

const photo = () => new File(['x'], 'p.jpg', { type: 'image/jpeg' })
const flour = (p = {}) => proposedItem({ name: 'Flour', canonicalName: 'flour', quantity: 5, unit: 'kg', location: 'pantry', brand: 'Five Roses', amountRead: false, ...p })

describe('package sizes from Open Food Facts', () => {
  it('only for a branded package whose weight or volume the AI estimated', () => {
    expect(needsSizeCheck(flour())).toBe(true)
    expect(needsSizeCheck(flour({ amountRead: true }))).toBe(false) // read on the label
    expect(needsSizeCheck(flour({ amountRead: undefined }))).toBe(false)
    expect(needsSizeCheck(flour({ brand: undefined }))).toBe(false)
    expect(needsSizeCheck(flour({ unit: 'pcs', quantity: 2 }))).toBe(false)
    expect(needsSizeCheck(flour({ quantity: null, unit: null, amountRead: undefined }))).toBe(true) // no amount at all
    expect(needsSizeCheck(flour({ quantity: null, unit: null, brand: undefined }))).toBe(false)
    expect(needsSizeCheck(flour({ quantity: 1, unit: 'bottle', amountRead: false }))).toBe(false)
  })

  it('counts the sizes sold, Canadian products first, the way a package says them', () => {
    const products = [
      { quantity: '2,5 kg', countries_tags: ['en:canada'] },
      { quantity: '2500 g', countries_tags: ['en:canada'] },
      { quantity: '10 kg', countries_tags: ['en:canada'] },
      { quantity: '5kg (11ib)', countries_tags: ['en:canada'] },
      { quantity: 'big bag', countries_tags: ['en:canada'] },
      { quantity: '1 kg', countries_tags: ['en:france'] },
    ]
    expect(commonSizes(products)).toEqual([
      { quantity: 2.5, unit: 'kg' },
      { quantity: 5, unit: 'kg' },
      { quantity: 10, unit: 'kg' },
    ])
    expect(commonSizes([{ quantity: '750 ml' }, { quantity: '1,89 L' }])).toEqual([{ quantity: 750, unit: 'mL' }, { quantity: 1.89, unit: 'L' }])
    expect(sameSize({ quantity: 5, unit: 'kg' }, { quantity: 4900, unit: 'g' })).toBe(true)
    expect(sameSize({ quantity: 5, unit: 'kg' }, { quantity: 5, unit: 'L' })).toBe(false)
  })

  it('searches Open Food Facts by text; a refusal throws', async () => {
    const urls: string[] = []
    const off = openFoodFacts(async (url) => {
      urls.push(String(url))
      return new Response(JSON.stringify({ products: [{ quantity: '2.5 kg', countries_tags: ['en:canada'] }] }))
    })
    expect(await off.sizes('Five Roses Farine')).toEqual([{ quantity: 2.5, unit: 'kg' }])
    expect(urls[0]).toBe('https://world.openfoodfacts.org/cgi/search.pl?search_terms=Five%20Roses%20Farine&search_simple=1&action=process&json=1&page_size=24&fields=quantity,countries_tags')
    await expect(openFoodFacts(async () => new Response('busy', { status: 503 })).sizes('x')).rejects.toThrow()
  })

  it('spaces the searches and asks the same thing once', async () => {
    const started: number[] = []
    const lookup = { find: async () => null, sizes: async () => (started.push(Date.now()), []) }
    await Promise.all([searchSizes(lookup, 'a', 50), searchSizes(lookup, 'b', 50), searchSizes(lookup, 'A ', 50)])
    expect(started).toHaveLength(2)
    expect(started[1] - started[0]).toBeGreaterThanOrEqual(45)
  })
})

describe('the review screen', () => {
  it('offers the sizes sold when the estimate is not one of them; tapping one sets the amount', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.aiItems = [[flour({ quantity: 4 }), proposedItem({ name: 'Milk', canonicalName: 'milk', quantity: 2, unit: 'L', brand: 'Natrel', amountRead: true })]]
    fake.state.packageSizes = { 'Five Roses Flour': [{ quantity: 2.5, unit: 'kg' }, { quantity: 10, unit: 'kg' }] }
    renderApp(fake.services, '/scan')
    fireEvent.change(await screen.findByTestId('camera-input'), { target: { files: [photo()] } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 1 photo' }))

    const sizes = await screen.findByRole('group', { name: 'Package sizes for Flour' })
    expect(within(sizes).getByText('Five Roses is sold in these sizes (Open Food Facts). Tap one if the package is full:')).toBeInTheDocument()
    // The milk's size was read on the label: never looked up.
    expect(fake.state.sizeLookups).toEqual(['Five Roses Flour'])
    fireEvent.click(within(sizes).getByRole('button', { name: '10 kg' }))
    expect(await screen.findByText('Open Food Facts lists Five Roses in this size.')).toBeInTheDocument()
    expect(screen.getByText(/^10 kg · Pantry/)).toBeInTheDocument()
  })

  it('a branded food with no amount gets the sizes sold too', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.aiItems = [[proposedItem({ name: 'Couscous', canonicalName: 'couscous', quantity: null, unit: null, location: 'pantry', brand: 'Tipiak' })]]
    fake.state.packageSizes = { 'Tipiak Couscous': [{ quantity: 500, unit: 'g' }, { quantity: 1, unit: 'kg' }] }
    renderApp(fake.services, '/scan')
    fireEvent.change(await screen.findByTestId('camera-input'), { target: { files: [photo()] } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 1 photo' }))

    const sizes = await screen.findByRole('group', { name: 'Package sizes for Couscous' })
    fireEvent.click(within(sizes).getByRole('button', { name: '500 g' }))
    expect(await screen.findByText('Open Food Facts lists Tipiak in this size.')).toBeInTheDocument()
    expect(screen.getByText(/^500 g · Pantry/)).toBeInTheDocument()
  })

  it('tries the English food name when the first search finds nothing', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.aiItems = [[flour({ name: 'Farine tout usage', quantity: 2.5 })]]
    fake.state.packageSizes = { 'Five Roses Farine tout usage': [], 'Five Roses flour': [{ quantity: 2.5, unit: 'kg' }] }
    renderApp(fake.services, '/scan')
    fireEvent.change(await screen.findByTestId('camera-input'), { target: { files: [photo()] } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 1 photo' }))
    expect(await screen.findByText('Open Food Facts lists Five Roses in this size.', {}, { timeout: 10_000 })).toBeInTheDocument()
    expect(fake.state.sizeLookups).toEqual(['Five Roses Farine tout usage', 'Five Roses flour'])
  }, 15_000)

  it('offline, or nothing known: the review shows no hint', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.aiItems = [[flour({ name: 'Sucre', canonicalName: 'sugar', brand: 'Redpath', quantity: 2 })]]
    renderApp(fake.services, '/scan')
    fireEvent.change(await screen.findByTestId('camera-input'), { target: { files: [photo()] } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 1 photo' }))
    await waitFor(() => expect(fake.state.sizeLookups).toEqual(['Redpath Sucre']))
    expect(screen.getByText(/^2 kg · Pantry/)).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Package sizes for Sucre' })).not.toBeInTheDocument()
    expect(screen.queryByText(/Open Food Facts/)).not.toBeInTheDocument()
  })
})
