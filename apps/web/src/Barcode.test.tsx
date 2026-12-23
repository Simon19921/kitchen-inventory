import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import i18n from './i18n'
import { categoryFromTags, openFoodFacts, parsePackageSize } from './lib/barcode'
import { contentSecurityPolicy } from './lib/securityHeaders'
import { createFakeServices } from './test/fakeServices'
import { renderApp } from './test/render'

let reads: string[][] = []
const stopped = vi.fn()

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
  reads = []
  stopped.mockClear()
  // A stand-in camera and barcode reader: each detect() returns the next codes in `reads`.
  Object.defineProperty(window, 'BarcodeDetector', {
    configurable: true,
    value: class {
      async detect() {
        return (reads.shift() ?? []).map((rawValue) => ({ rawValue }))
      }
    },
  })
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [{ stop: stopped }] })) },
  })
  Object.defineProperty(HTMLMediaElement.prototype, 'readyState', { configurable: true, get: () => 4 })
  HTMLMediaElement.prototype.play = vi.fn(async () => {})
})

afterEach(() => {
  delete (window as { BarcodeDetector?: unknown }).BarcodeDetector
})

describe('barcode', () => {
  it('reads the barcode live, fills in the form from the product database, and stops the camera', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.products['3017620422003'] = { name: 'Nutella', quantity: 400, unit: 'g', category: 'condiments' }
    reads = [[], ['3017620422003']]
    renderApp(fake.services, '/inventory/new')
    fireEvent.click(await screen.findByRole('button', { name: 'Scan a barcode' }))
    expect(await screen.findByRole('heading', { name: 'Point the camera at the barcode' })).toBeInTheDocument()
    expect(await screen.findByText(/Filled in from Open Food Facts/, {}, { timeout: 3000 })).toBeInTheDocument()
    expect(fake.state.productLookups).toEqual(['3017620422003'])
    expect(stopped).toHaveBeenCalled()
    expect(screen.getByLabelText('Name')).toHaveValue('Nutella')
    expect(screen.getByLabelText('Quantity')).toHaveValue('400')
    fireEvent.click(screen.getByRole('button', { name: 'Add to inventory' }))
    await waitFor(() => expect(fake.state.items.map((i) => [i.name, i.quantity, i.unit, i.category])).toEqual([['Nutella', 400, 'g', 'condiments']]))
  })

  it('an unknown product or no connection says to type the name; cancel stops the camera', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    reads = [['12345670']]
    renderApp(fake.services, '/inventory/new')
    fireEvent.click(await screen.findByRole('button', { name: 'Scan a barcode' }))
    expect(await screen.findByText('Open Food Facts doesn’t know this product. Type its name below.')).toBeInTheDocument()
    reads = [['00000000']]
    fireEvent.click(screen.getByRole('button', { name: 'Scan a barcode' }))
    expect(await screen.findByText(/Couldn’t look up the product/)).toBeInTheDocument()
    reads = []
    fireEvent.click(screen.getByRole('button', { name: 'Scan a barcode' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: 'Scan a barcode' })).toBeInTheDocument()
    expect(stopped).toHaveBeenCalledTimes(3)
  })

  it('a lookup slower than a screen update still fills in the form', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.products['3017620422003'] = { name: 'Nutella', quantity: 400, unit: 'g', category: 'condiments' }
    fake.state.productDelayMs = 80
    reads = [['3017620422003']]
    renderApp(fake.services, '/inventory/new')
    fireEvent.click(await screen.findByRole('button', { name: 'Scan a barcode' }))
    expect(await screen.findByRole('button', { name: /Looking up the product/ })).toBeInTheDocument()
    expect(await screen.findByText(/Filled in from Open Food Facts/, {}, { timeout: 3000 })).toBeInTheDocument()
    expect(screen.getByLabelText('Name')).toHaveValue('Nutella')
  })

  async function scanSlowly() {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.products['3017620422003'] = { name: 'Nutella', quantity: 400, unit: 'g', category: 'condiments' }
    fake.state.productDelayMs = 80
    reads = [['3017620422003']]
    renderApp(fake.services, '/inventory/new')
    fireEvent.click(await screen.findByRole('button', { name: 'Scan a barcode' }))
    await screen.findByRole('button', { name: /Looking up the product/ })
    return fake
  }
  const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
  const looked = () => screen.findByRole('button', { name: 'Scan a barcode' })
  const form = () => ['Name', 'Category', 'Quantity', 'Unit'].map((l) => (screen.getByLabelText(l) as HTMLInputElement).value)

  it('what was typed during a slow lookup stays', async () => {
    await scanSlowly()
    type('Name', 'Carrots')
    type('Quantity', '6')
    type('Unit', 'bag')
    await looked()
    expect(form()).toEqual(['Carrots', 'produce', '6', 'bag'])
    expect(screen.queryByText(/Filled in from Open Food Facts/)).not.toBeInTheDocument()
  })

  it('a name typed during a slow lookup stays, and the empty amount is filled', async () => {
    await scanSlowly()
    type('Name', 'Carrots')
    await looked()
    expect(form()).toEqual(['Carrots', 'produce', '400', 'g'])
    expect(screen.getByText(/Filled in from Open Food Facts/)).toBeInTheDocument()
  })

  it('an amount and a place chosen during a slow lookup stay, and the name is filled', async () => {
    await scanSlowly()
    type('Quantity', '2')
    type('Unit', 'jar')
    fireEvent.click(screen.getByRole('radio', { name: 'Freezer' }))
    await looked()
    expect(form()).toEqual(['Nutella', 'condiments', '2', 'jar'])
    expect(screen.getByRole('radio', { name: 'Freezer' })).toBeChecked()
  })

  it('leaving while the camera permission is asked turns the camera off when it starts', async () => {
    let allow: (s: unknown) => void = () => {}
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn(() => new Promise((done) => (allow = done))) },
    })
    const view = renderApp(createFakeServices({ signedIn: true, household: true }).services, '/inventory/new')
    fireEvent.click(await screen.findByRole('button', { name: 'Scan a barcode' }))
    view.unmount()
    await act(async () => allow({ getTracks: () => [{ stop: stopped }] }))
    expect(stopped).toHaveBeenCalledTimes(1)
  })

  it('no button where the browser can’t read barcodes (iPhone Safari today)', async () => {
    delete (window as { BarcodeDetector?: unknown }).BarcodeDetector
    renderApp(createFakeServices({ signedIn: true, household: true }).services, '/inventory/new')
    await screen.findByLabelText('Name')
    expect(screen.queryByRole('button', { name: 'Scan a barcode' })).not.toBeInTheDocument()
  })

  it('Open Food Facts: only the number is sent; the name follows the household’s language', async () => {
    const urls: string[] = []
    const off = openFoodFacts(async (url) => {
      urls.push(String(url))
      return new Response(JSON.stringify({ status: 1, product: { product_name: 'Lait', product_name_en: 'Milk 2%', product_name_fr: 'Lait 2 %', quantity: '1,89 L', categories_tags: ['en:dairies', 'en:milks'] } }))
    })
    expect(await off.find('0068700100512', 'fr-CA')).toEqual({ name: 'Lait 2 %', quantity: 1.89, unit: 'L', category: 'dairy' })
    expect((await off.find('0068700100512', 'en'))?.name).toBe('Milk 2%')
    expect(urls[0]).toBe('https://world.openfoodfacts.org/api/v2/product/0068700100512.json?fields=product_name,product_name_fr,product_name_en,quantity,categories_tags')
    expect(await off.find('not-a-code', 'en')).toBeNull()
    const missing = openFoodFacts(async () => new Response(JSON.stringify({ status: 0 }), { status: 404 }))
    expect(await missing.find('12345670', 'en')).toBeNull()
    expect(contentSecurityPolicy('https://x.supabase.co')).toContain('https://world.openfoodfacts.org')
  })

  it('package sizes and kinds of food', () => {
    expect(parsePackageSize('400 g ℮')).toEqual({ quantity: 400, unit: 'g' })
    expect(parsePackageSize('33 cl')).toEqual({ quantity: 330, unit: 'mL' })
    expect(parsePackageSize('6 x 100 g')).toBeNull()
    expect(categoryFromTags(['en:frozen-foods', 'en:vegetables'])).toBe('frozen')
    expect(categoryFromTags(['en:breakfasts'])).toBe('other')
  })
})
