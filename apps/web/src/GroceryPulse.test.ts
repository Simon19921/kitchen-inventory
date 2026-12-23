import { beforeEach, describe, expect, it, vi } from 'vitest'
import { matchProduct, onlinePrice, onlinePrices, parseDay, savedCity, saveCity } from './lib/grocerypulse'
import { onlineSource, setManualPrice } from './lib/prices'

/** GroceryPulse's answer for one product in a city (its /api/shopper/compare shape). */
function answer(id: number, rows: { key: string; price: number; sale?: boolean }[]) {
  return {
    stores: rows.map((r) => ({
      key: r.key,
      totalCad: r.price,
      pricedItemIds: [id],
      onSaleItemIds: r.sale ? [id] : [],
      itemObservationDates: [{ itemId: id, observedAt: '2026-12-17' }],
      storeLinks: [{ itemId: id, url: `https://www.${r.key}.ca/p/${id}` }],
    })),
  }
}
function fakeFetch(body: unknown, ok = true) {
  return vi.fn(async () => ({ ok, json: async () => body }) as Response) as unknown as typeof fetch & ReturnType<typeof vi.fn>
}

beforeEach(() => localStorage.clear())

describe('matching a list line to a GroceryPulse product', () => {
  it('reads English and French, plural or not, with or without accents', () => {
    expect(matchProduct('chicken')?.id).toBe(7)
    expect(matchProduct('Poulet')?.id).toBe(7)
    expect(matchProduct('Poitrines de poulet')?.id).toBe(7)
    expect(matchProduct('Œufs')?.id).toBe(3)
    expect(matchProduct('Lait 2%')?.id).toBe(1)
    expect(matchProduct('Bleuets')?.id).toBe(22)
  })

  it('the longest name wins', () => {
    expect(matchProduct('chicken thighs')?.id).toBe(50)
    expect(matchProduct('Lait d’avoine')?.id).toBe(114)
    expect(matchProduct('Beurre d’arachide')?.id).toBe(32)
    expect(matchProduct('Patates douces')?.id).toBe(107)
    expect(matchProduct('Jus de pomme')?.id).toBe(139)
  })

  it('another food that holds a product’s name gets no price', () => {
    for (const name of [
      'Chicken broth', 'Bouillon de poulet', 'Coconut milk', 'Lait de coco', 'Tomato paste', 'Pâte de tomate', 'Rice vinegar', 'Vinaigre de riz',
      'Egg whites', 'Blancs d’œufs', 'Apple cider vinegar', 'Ground chicken', 'Poulet haché', 'Chocolate milk', 'Brown sugar', 'Whole wheat flour', 'Orange zest',
    ]) {
      expect(matchProduct(name), name).toBeNull()
    }
  })

  it('a size, cut or other harmless word keeps the price', () => {
    const lines: [string, number][] = [
      ['Boneless chicken breasts', 7], ['Boneless skinless chicken thighs', 50], ['Poitrines de poulet désossées sans peau', 7],
      ['2% milk', 1], ['Lait 2 %', 1], ['Milk 3.25%', 1], ['Lait écrémé', 1], ['Large eggs', 3], ['Gros œufs', 3], ['Œufs gros', 3], ['A dozen eggs', 3],
      ['Basmati rice', 136], ['Lean ground beef', 8], ['Extra-virgin olive oil', 135], ['Unsalted butter', 2], ['Beurre salé', 2],
      ['Cheddar cheese', 4], ['Feta cheese', 116], ['All-purpose flour', 35], ['Fresh organic spinach 454 g', 102], ['Gousses d’ail', 103],
    ]
    for (const [name, id] of lines) expect(matchProduct(name)?.id, name).toBe(id)
  })

  it.each([
    // Cut words go with the products they describe; anything else is another food.
    ['Filet de boeuf', null], ['Beef filet', null], ['Poitrine de boeuf', null], ['Beef brisket breast', null], ['Boneless beef', null], ['Whole beef', null],
    ['Filet de porc', null], ['Cuisse de porc', null], ['Pork leg', null], ['Pork fillet', null],
    ['Filet de thon', null], ['Tuna fillet', null],
    ['Whole chicken', null], ['Poulet entier', null], ['Chicken leg', null], ['Cuisse de porc désossée', null], ['Chicken fillet', null],
    ['Chicken bones', null], ['Os de poulet', null], ['Chicken skin', null], ['Peau de poulet', null], ['Saumon entier', null], ['Salmon skin', null],
    ['Chicken breast', 7], ['Poitrines de poulet', 7], ['Poulet, poitrines', 7], ['Boneless skinless chicken breasts', 7], ['Bone-in skin-on chicken breasts', 7],
    ['Poitrines de poulet avec peau', 7], ['Chicken breast fillets', 7], ['Chicken breast filets', 7], ['Chicken thigh fillets', 50], ['Filets de poitrine de poulet', 7],
    ['Chicken thighs', 50], ['Cuisses de poulet', 50], ['Hauts de cuisse désossés', 50], ['Skin-on drumsticks', 120], ['Pilons de poulet avec peau', 120],
    ['Boneless pork chops', 9], ['Côtelettes de porc désossées', 9], ['Boneless skinless pork chops', 9],
    ['Salmon fillet', 11], ['Filets de saumon', 11], ['Filet de saumon sans peau', 11], ['Skinless salmon fillets', 11],
    ['Poitrine de porc', 123],
    ['Whole wheat bread', 14], ['Pain de blé entier', 14], ['Whole milk', 1], ['Lait entier', 1],
  ])('%s: %s', (name, id) => {
    expect(matchProduct(name)?.id ?? null).toBe(id)
  })

  it.each([
    'Petit lait', 'Petit-lait', 'petits laits', 'Jaune d\'oeuf', 'Jaune d’oeuf', 'Jaune d\'œuf', 'Jaune d’œuf', 'Jaunes d\'oeufs', 'JAUNES D’ŒUFS', '2 gros jaunes d’œufs',
    'Petit pain', 'Petits pains', 'Petits pains de blé entier', 'Petit-beurre', 'Petits beurres',
  ])('%s is another food than the one it names: no price', (name) => {
    expect(matchProduct(name)).toBeNull()
  })

  it('the same words stay harmless where they only describe the food', () => {
    const lines: [string, number][] = [
      ['Petits œufs', 3], ['Petite laitue', 28], ['Petites pommes', 19], ['Oignons jaunes', 24], ['Pommes de terre jaunes', 23],
      ['Petit sac de lait', 1], ['Petits pains à hamburger', 17], ['Petits pains hot dog', 138],
    ]
    for (const [name, id] of lines) expect(matchProduct(name)?.id, name).toBe(id)
  })

  it('a date without a time is that day here, not UTC midnight', () => {
    const d = parseDay('2026-12-17')
    expect([d.getDate(), d.getHours()]).toEqual([17, 12])
    expect(parseDay('2026-12-17T03:00:00.000Z').getTime()).toBe(Date.parse('2026-12-17T03:00:00.000Z'))
  })

  it('food it doesn’t track has no product (whole words only)', () => {
    expect(matchProduct('Black pepper')).toBeNull()
    expect(matchProduct('Saffron')).toBeNull()
    expect(matchProduct('Thermos')).toBeNull()
  })
})

describe('online prices', () => {
  it('asks once a day per product and city, even for several stores at once', async () => {
    const f = fakeFetch(answer(7, [{ key: 'maxi', price: 11.0, sale: true }, { key: 'metro', price: 15.4 }]))
    const [maxi, metro] = await Promise.all([onlinePrice('montreal', 'maxi', 'Poulet', f), onlinePrice('montreal', 'metro', 'chicken breast', f)])
    expect(maxi).toEqual({ price: 11, onSale: true, at: '2026-12-17', url: 'https://www.maxi.ca/p/7', size: '1 kg' })
    expect(metro?.price).toBe(15.4)
    await onlinePrice('montreal', 'iga', 'Poulet', f)
    expect(f).toHaveBeenCalledOnce()
    expect(f.mock.calls[0][0]).toBe('https://grocerypulse.ca/api/shopper/compare?city=montreal&items=7')
  })

  it('a chain without the price or an unknown food has none', async () => {
    const f = fakeFetch(answer(7, [{ key: 'maxi', price: 11 }]))
    expect(await onlinePrice('montreal', 'superc', 'Poulet', f)).toBeNull()
    expect(await onlinePrice('montreal', 'maxi', 'Saffron', f)).toBeNull()
  })

  it('reads the other chains GroceryPulse follows in Québec (Provigo, Giant Tiger, Wholesale Club, Voilà)', async () => {
    const f = fakeFetch(answer(7, [{ key: 'provigo', price: 14 }, { key: 'gianttiger', price: 12 }, { key: 'wholesaleclub', price: 10.5 }, { key: 'voila', price: 16 }]))
    expect((await onlinePrice('montreal', 'provigo', 'Poulet', f))?.price).toBe(14)
    expect((await onlinePrice('montreal', 'gianttiger', 'Poulet', f))?.price).toBe(12)
    expect((await onlinePrice('montreal', 'wholesaleclub', 'Poulet', f))?.price).toBe(10.5)
    expect((await onlinePrice('montreal', 'voila', 'Poulet', f))?.price).toBe(16)
  })

  it('a refused or failed request gives no prices and is asked again later', async () => {
    expect(await onlinePrices('montreal', 7, fakeFetch({}, false))).toBeNull()
    const broken = vi.fn(async () => Promise.reject(new Error('offline'))) as unknown as typeof fetch
    expect(await onlinePrices('montreal', 7, broken)).toBeNull()
    const f = fakeFetch(answer(7, [{ key: 'maxi', price: 11 }]))
    expect((await onlinePrices('montreal', 7, f))?.byStore.maxi.price).toBe(11)
  })

  it('a price typed on this phone wins over the online price', async () => {
    const f = fakeFetch(answer(1, [{ key: 'metro', price: 6.79 }]))
    const source = onlineSource('h1', 's-metro', 'metro', 'montreal', f)
    expect((await source.findProducts('Lait'))[0]).toMatchObject({ price: 6.79, size: '4 L', source: 'https://www.metro.ca/p/1' })
    setManualPrice('h1', 's-metro', 'Lait', { price: 5.49, size: '4 L', onSale: true })
    expect((await source.findProducts('Lait'))[0]).toMatchObject({ price: 5.49, source: 'manual' })
  })

  it('the city is kept on this phone', () => {
    expect(savedCity()).toBeNull()
    saveCity('quebec-city')
    expect(savedCity()).toBe('quebec-city')
    saveCity(null)
    expect(savedCity()).toBeNull()
  })
})
