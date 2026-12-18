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
}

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

/** The app's category from Open Food Facts' categories (most specific first). */
const CATEGORY_TAGS: [RegExp, Category][] = [
  [/^en:(frozen-foods|frozen-desserts|ice-creams)/, 'frozen'],
  [/^en:eggs$/, 'eggs'],
  [/^en:(seafood|fishes|fish-and-seafood|shrimps)/, 'seafood'],
  [/^en:(meats|poultries|sausages|hams|bacon)/, 'meat'],
  [/^en:(dairies|milks|cheeses|yogurts|butters|creams)/, 'dairy'],
  [/^en:(breads|viennoiseries|tortillas|bagels)/, 'bakery'],
  [/^en:(fruits|fresh-fruits)/, 'fruit'],
  [/^en:(vegetables|fresh-vegetables|potatoes)/, 'produce'],
  [/^en:(canned-foods|canned-)/, 'canned'],
  [/^en:(cereals-and-potatoes|cereals-and-their-products|pastas|rices|flours|breakfast-cereals|legumes)/, 'grains'],
  [/^en:(sauces|condiments|spreads|oils|vinegars|spices|sweet-spreads)/, 'condiments'],
  [/^en:(snacks|biscuits|chips|crackers|confectioneries|chocolates)/, 'snacks'],
  [/^en:(beverages|waters|juices|sodas|coffees|teas)/, 'beverages'],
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

/** Open Food Facts' read API (no key; about 100 product reads a minute per user, far above one household's use). */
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
  }
}
