import type { InventoryItem, ItemLocation, Units } from '../services/types'

/** Days from today (local calendar) to a YYYY-MM-DD date. Negative when past. */
export function daysUntil(isoDate: string, today: Date = new Date()): number {
  const [y, m, d] = isoDate.split('-').map(Number)
  const target = Date.UTC(y, m - 1, d)
  const now = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
  return Math.round((target - now) / 86_400_000)
}

/** Today's local date as YYYY-MM-DD (for date inputs). */
export function todayIso(today: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`
}

/** Default inventory order: soonest expiry first, undated items last, then by name. */
export function sortBySoonestExpiry(items: InventoryItem[], locale = 'en'): InventoryItem[] {
  return [...items].sort((a, b) => {
    if (a.expiresOn !== b.expiresOn) {
      if (!a.expiresOn) return 1
      if (!b.expiresOn) return -1
      return a.expiresOn < b.expiresOn ? -1 : 1
    }
    return a.name.localeCompare(b.name, locale, { sensitivity: 'base' })
  })
}

/** Case- and accent-insensitive match on the name. */
export function matchesSearch(item: InventoryItem, query: string): boolean {
  const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
  const q = norm(query.trim())
  return !q || norm(item.name).includes(q) || (item.canonicalName ? norm(item.canonicalName).includes(q) : false)
}

export function filterItems(items: InventoryItem[], location: ItemLocation | 'all', query: string): InventoryItem[] {
  return items.filter((i) => (location === 'all' || i.location === location) && matchesSearch(i, query))
}

/** Items to show under "Expiring soon": past or within `days` days, soonest first. */
export function expiringSoon(items: InventoryItem[], days: number, today: Date = new Date()): InventoryItem[] {
  return sortBySoonestExpiry(items.filter((i) => i.expiresOn !== null && daysUntil(i.expiresOn, today) <= days))
}

export const EXPIRING_SOON_DAYS = 3

/** Unit suggestions for the quantity field. Free text is still allowed. */
export function unitSuggestions(units: Units): string[] {
  const common = ['pcs', 'pack', 'can', 'jar', 'bottle', 'box', 'bag', 'doz']
  return units === 'imperial' ? ['oz', 'lb', 'fl oz', 'cup', 'qt', 'gal', ...common] : ['g', 'kg', 'mL', 'L', ...common]
}

/** "1.5" → 1.5, "1,5" → 1.5 (French keyboards), "" → null. NaN for anything else. */
export function parseQuantity(text: string): number | null {
  const t = text.trim().replace(',', '.')
  if (!t) return null
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : Number.NaN
}

export function formatQuantity(item: Pick<InventoryItem, 'quantity' | 'unit'>, locale: string): string {
  const q = item.quantity === null ? '' : new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(item.quantity)
  return [q, item.unit ?? ''].filter(Boolean).join(' ')
}
