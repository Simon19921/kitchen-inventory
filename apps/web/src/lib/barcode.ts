// Barcodes (owner answer 2026-12-18): a packaged food's barcode, read live by the phone's camera
// (BarcodeDetector, Android Chrome; nothing is saved), gives its name and size from Open Food
// Facts, a free and open food database (ODbL). Only the barcode number leaves the phone, straight
// from the phone to Open Food Facts; the app's server is never involved.
import type { Category, Language } from '../services/types'

export type FoundProduct = { name: string; quantity: number | null; unit: string | null; category: Category }

/** A product database behind one interface (Open Food Facts today), so it can be swapped. */
export interface ProductLookup {
  /** The product for a barcode, or null when the database doesn't know it. Throws when offline. */
  find(code: string, language: Language): Promise<FoundProduct | null>
  /**
   * The package sizes a product is sold in, most common first, from a text search ("Five Roses
   * farine"). Empty when nothing is known. Throws when offline or refused.
   */
  sizes(query: string): Promise<PackageSize[]>
}

export type PackageSize = { quantity: number; unit: string }

export const OPEN_FOOD_FACTS = 'https://world.openfoodfacts.org'

/** EAN-13, EAN-8, UPC-A and UPC-E: the barcodes on food packages. */
export const FOOD_BARCODES = ['ean_13', 'ean_8', 'upc_a', 'upc_e']

export const isBarcode = (code: string) => /^\d{8,14}$/.test(code)

/** True when this browser can read barcodes from the camera (Chrome on Android; not iPhone Safari yet). */
export function canScanBarcodes(): boolean {
  return typeof window !== 'undefined' && 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia
}

/** "500 g", "1,89 L", "400 g ℮", "33 cl" → an amount the inventory understands; packs of several ("6 x 100 g") stay unknown. */
export function parsePackageSize(text: string | undefined | null): { quantity: number; unit: string } | null {
  const m = (text ?? '').trim().match(/^(\d+(?:[.,]\d+)?)\s*(kg|g|mg|l|ml|cl)\b/i)
  if (!m) return null
  const value = Number(m[1].replace(',', '.'))
  const unit = m[2].toLowerCase()
  if (!(value > 0)) return null
  if (unit === 'cl') return { quantity: value * 10, unit: 'mL' }
  if (unit === 'ml') return { quantity: value, unit: 'mL' }
  if (unit === 'l') return { quantity: value, unit: 'L' }
  if (unit === 'mg') return null
  return { quantity: value, unit }
}

/**
 * The app's category from Open Food Facts' tags, the first rule that fits. The order matters: a
 * product has many tags, and wide ones ("fruits-and-vegetables-based-foods" on a can of tomatoes,
 * "legumes-and-their-products" on peanut butter) say less than how it is sold.
 */
const CATEGORY_TAGS: [RegExp, Category][] = [
  // A real expiry date, whatever they are made of: never filed with food that keeps (lib/bestBefore.ts).
  [/^en:(baby-foods|baby-milks|infant-|meal-replacements|dietary-supplements|food-supplements)/, 'other'],
  [/^en:(frozen-foods|frozen-desserts|ice-creams)/, 'frozen'],
  [/^en:(canned-foods|canned-)/, 'canned'],
  [/^en:eggs$/, 'eggs'],
  [/^en:(seafood|fishes|fish-and-seafood|shrimps)/, 'seafood'],
  [/^en:(meats|poultries|sausages|hams|bacon)/, 'meat'],
  [/^en:(dairies|milks|cheeses|yogurts|butters|creams)/, 'dairy'],
  [/^en:(breads|viennoiseries|tortillas|bagels)/, 'bakery'],
  [/^en:(beverages|waters|juices|fruit-juices|sodas|coffees|teas)/, 'beverages'],
  [/^en:(sauces|condiments|spreads|oils|vinegars|spices|sweet-spreads)/, 'condiments'],
  [/^en:(snacks|biscuits|chips|crackers|confectioneries|chocolates)/, 'snacks'],
  [/^en:(fruits|fresh-fruits|dried-fruits|fruits-based-foods)$/, 'fruit'],
  [/^en:(vegetables|fresh-vegetables|potatoes)/, 'produce'],
  [/^en:(cereals-and-potatoes|cereals-and-their-products|pastas|rices|flours|breakfast-cereals|legumes)/, 'grains'],
]

export function categoryFromTags(tags: readonly string[] | undefined): Category {
  for (const [pattern, category] of CATEGORY_TAGS) if ((tags ?? []).some((t) => pattern.test(t))) return category
  return 'other'
}

type OffProduct = {
  product_name?: string
  product_name_fr?: string
  product_name_en?: string
  quantity?: string
  categories_tags?: string[]
}

/** Open Food Facts' read API (no key; 15 product reads a minute per user, above one household's use). */
export function openFoodFacts(fetcher: typeof fetch = (...a) => fetch(...a)): ProductLookup {
  return {
    async find(code, language) {
      if (!isBarcode(code)) return null
      const fields = 'product_name,product_name_fr,product_name_en,quantity,categories_tags'
      const res = await fetcher(`${OPEN_FOOD_FACTS}/api/v2/product/${code}.json?fields=${fields}`)
      if (res.status === 404) return null
      if (!res.ok) throw new Error(`Open Food Facts answered ${res.status}`)
      const body = (await res.json()) as { status?: number; product?: OffProduct }
      const p = body.status === 1 ? body.product : undefined
      if (!p) return null
      const names = language === 'fr-CA' ? [p.product_name_fr, p.product_name, p.product_name_en] : [p.product_name_en, p.product_name, p.product_name_fr]
      const name = names.map((n) => n?.trim()).find(Boolean)
      if (!name) return null
      const size = parsePackageSize(p.quantity)
      return { name: name.slice(0, 120), quantity: size?.quantity ?? null, unit: size?.unit ?? null, category: categoryFromTags(p.categories_tags) }
    },
    async sizes(query) {
      // The full-text search (10 a minute per user; never search-as-you-type, per Open Food Facts).
      const q = encodeURIComponent(query.trim().slice(0, 100))
      const res = await fetcher(`${OPEN_FOOD_FACTS}/cgi/search.pl?search_terms=${q}&search_simple=1&action=process&json=1&page_size=24&fields=quantity,countries_tags`)
      if (!res.ok) throw new Error(`Open Food Facts answered ${res.status}`)
      const body = (await res.json()) as { products?: { quantity?: string; countries_tags?: string[] }[] }
      return commonSizes(body.products ?? [])
    },
  }
}

/** Grams or millilitres, to compare sizes written in different units. */
function base(size: PackageSize): { amount: number; dim: 'mass' | 'volume' } | null {
  const factor: Record<string, [number, 'mass' | 'volume']> = { g: [1, 'mass'], kg: [1000, 'mass'], mL: [1, 'volume'], L: [1000, 'volume'] }
  const f = factor[size.unit]
  return f ? { amount: size.quantity * f[0], dim: f[1] } : null
}

/** True for an amount in g, kg, mL or L: one a package size can confirm. */
export const isWeightOrVolume = (unit: string | null) => unit !== null && ['g', 'kg', 'mL', 'L'].includes(unit)

/** The same package size, within 3% (5 kg and 5000 g; 1,89 L and 1890 mL). */
export function sameSize(a: PackageSize, b: PackageSize): boolean {
  const x = base(a)
  const y = base(b)
  return !!x && !!y && x.dim === y.dim && Math.abs(x.amount - y.amount) <= 0.03 * Math.max(x.amount, y.amount)
}

/** The sizes products are sold in, most common first (Canadian products when there are), at most 4. */
export function commonSizes(products: { quantity?: string; countries_tags?: string[] }[]): PackageSize[] {
  const canadian = products.filter((p) => p.countries_tags?.includes('en:canada'))
  const counted: { size: PackageSize; count: number }[] = []
  for (const p of canadian.length ? canadian : products) {
    const found = parsePackageSize(p.quantity)
    if (!found) continue
    const b = base(found)!
    // Shown the way a package says it: 2.5 kg, not 2500 g.
    const size = b.amount >= 1000 ? { quantity: b.amount / 1000, unit: b.dim === 'mass' ? 'kg' : 'L' } : { quantity: b.amount, unit: b.dim === 'mass' ? 'g' : 'mL' }
    const same = counted.find((c) => sameSize(c.size, size))
    if (same) same.count++
    else counted.push({ size, count: 1 })
  }
  return counted
    .sort((a, b) => b.count - a.count || base(a.size)!.amount - base(b.size)!.amount)
    .slice(0, 4)
    .map((c) => c.size)
}
