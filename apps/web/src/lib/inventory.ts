import { twoLetters } from './letters'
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

/** By name, capitals and accents aside. */
export const byName = (a: { name: string }, b: { name: string }, locale?: string) => a.name.localeCompare(b.name, locale, { sensitivity: 'base' })

/** For what is about to expire: soonest first, undated items last, then by name. */
export function sortBySoonestExpiry(items: InventoryItem[], locale = 'en'): InventoryItem[] {
  return [...items].sort((a, b) => {
    if (a.expiresOn !== b.expiresOn) {
      if (!a.expiresOn) return 1
      if (!b.expiresOn) return -1
      return a.expiresOn < b.expiresOn ? -1 : 1
    }
    return byName(a, b, locale)
  })
}

/** The order of every list of food (owner request 2026-12-22): what expires soon first, soonest at
 *  the top, then the rest by name. */
export function sortFood(items: InventoryItem[], locale = 'en', today: Date = new Date()): InventoryItem[] {
  const soon = expiringSoon(items, EXPIRING_SOON_DAYS, today, locale)
  const first = new Set(soon)
  return [...soon, ...items.filter((i) => !first.has(i)).sort((a, b) => byName(a, b, locale))]
}

/** The English plurals that don't start with the whole word, or only add "es". */
function englishPlural(word: string): string[] {
  if (/[^aeiou]y$/.test(word)) return [`${word.slice(0, -1)}ies`]
  return /(o|ch|sh)$/.test(word) ? [`${word}es`] : []
}

/** Match on the name without minding capitals, accents, apostrophes, plurals or word order: "oeufs"
 *  finds "Œuf", "tomatoes" finds "Tomato", and "poitrine poulet" finds "Poitrines de poulet". */
export function matchesSearch(item: InventoryItem, query: string): boolean {
  const norm = (s: string) => twoLetters(s).normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/’/g, "'").toLowerCase()
  const words = norm(query).split(/\s+/).filter(Boolean)
  // Every word in the same name: the one shown, or the AI's simple one.
  return [item.name, item.canonicalName ?? ''].some((name) => {
    const n = norm(name)
    // From their start only: "pie" is inside "poppies", which is no reason to find poppy seeds.
    // Five letters or more may be the end of one: "berries" finds "Strawberry".
    const plurals = (n.match(/\p{L}{3,}/gu) ?? []).flatMap(englishPlural)
    // "Berr" finds "Strawberry": the berries are the one compound word searched from inside.
    const berry = /berr(?:y|ie)/.test(n)
    return words.every((w) => startsWord(n, w) || (berry && ('berries'.startsWith(w) || 'berry'.startsWith(w)) && n.includes(w)) || plurals.some((p) => p.startsWith(w) || (w.length > 4 && p.endsWith('ies') && p.includes(w))) || (w.length > 3 && /[sx]$/.test(w) && hasWord(n, w.slice(0, -1))))
  })
}

/** A word that starts there: "oeuf" is not in "Bœuf", nor "ham" in "Champignons" (review of 2026-12-30). */
function startsWord(text: string, word: string): boolean {
  const literal = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?<![\\p{L}\\p{N}])${literal}`, 'u').test(text)
}

/** A whole word, plural or not: "noix" without its x must not find "noir". */
function hasWord(text: string, word: string): boolean {
  const literal = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?<!\\p{L})${literal}[sx]?(?!\\p{L})`, 'u').test(text)
}

export function filterItems(items: InventoryItem[], location: ItemLocation | 'all', query: string): InventoryItem[] {
  return items.filter((i) => (location === 'all' || i.location === location) && matchesSearch(i, query))
}

/** Items to show under "Expiring soon": past or within `days` days, soonest first. */
export function expiringSoon(items: InventoryItem[], days: number, today: Date = new Date(), locale = 'en'): InventoryItem[] {
  return sortBySoonestExpiry(items.filter((i) => i.expiresOn !== null && daysUntil(i.expiresOn, today) <= days), locale)
}

export const EXPIRING_SOON_DAYS = 3

/** For Home's short list: what can still be eaten in time first, then what is past, the latest first. */
export function inTimeFirst(items: InventoryItem[], today: Date = new Date()): InventoryItem[] {
  const past = items.filter((i) => i.expiresOn !== null && daysUntil(i.expiresOn, today) < 0)
  return [...items.filter((i) => !past.includes(i)), ...past.reverse()]
}

/** Unit suggestions for the quantity field. Free text is still allowed. */
export function unitSuggestions(units: Units): string[] {
  const common = ['pcs', 'pack', 'can', 'jar', 'bottle', 'box', 'bag', 'doz']
  return units === 'imperial' ? ['oz', 'lb', 'fl oz', 'cup', 'qt', 'gal', ...common] : ['g', 'kg', 'mL', 'L', ...common]
}

/** "1.5" → 1.5, "1,5" → 1.5 (French keyboards), ".5" → 0.5, "½", "1 ½" and "1 1/2" → 1.5, "" → null.
 *  In English only, "1,000" and "12,500.5" are thousands; but not "1,250" kg, as a scale's label says
 *  it in Québec. NaN for anything else, and for more than the database can hold. `language`: the
 *  app's, unless given. */
export function parseQuantity(text: string, unit?: string | null, language: string = document.documentElement.lang): number | null {
  const typed = text.trim()
  const thousands = language.startsWith('en') && /^[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/.test(typed) && !(/^\d+,\d{3}$/.test(typed) && /^(kg|l|lb|gal|qt)$/i.test(unit?.trim() ?? ''))
  const t = thousands ? typed.replaceAll(',', '') : typed.replace(',', '.')
  if (!t) return null
  const n = /^(\d+(\.\d*)?|\.\d+)$/.test(t) ? Number(t) : fraction(t)
  return n < 99_999_999 ? n : Number.NaN
}

const GLYPHS: Record<string, number> = { '½': 1 / 2, '¼': 1 / 4, '¾': 3 / 4, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 1 / 8 }

/** A written fraction, to the thousandth; NaN when it isn't one ("1/0", "1 000"). */
function fraction(t: string): number {
  const glyph = t.match(/^(?:(\d+)\s*)?([½¼¾⅓⅔⅛])$/)
  const slash = t.match(/^(?:(\d+)\s+)?(\d+)\/(\d+)$/)
  const n = glyph ? Number(glyph[1] ?? 0) + GLYPHS[glyph[2]] : slash && Number(slash[3]) > 0 ? Number(slash[1] ?? 0) + Number(slash[2]) / Number(slash[3]) : Number.NaN
  return Math.round(n * 1000) / 1000
}

/**
 * Count units the AI writes in English ("bottle", "pcs"), shown in the phone's language and in
 * the plural when there are several: [English one, English several, French one, French several].
 * Metric units (g, kg, ml, L) and anything typed by hand are shown as they are.
 */
const COUNT_UNITS: Record<string, [string, string, string, string]> = {
  pcs: ['pc', 'pcs', 'unité', 'unités'],
  pc: ['pc', 'pcs', 'unité', 'unités'],
  piece: ['piece', 'pieces', 'unité', 'unités'],
  bottle: ['bottle', 'bottles', 'bouteille', 'bouteilles'],
  jar: ['jar', 'jars', 'pot', 'pots'],
  tub: ['tub', 'tubs', 'pot', 'pots'],
  can: ['can', 'cans', 'conserve', 'conserves'],
  carton: ['carton', 'cartons', 'carton', 'cartons'],
  box: ['box', 'boxes', 'boîte', 'boîtes'],
  bag: ['bag', 'bags', 'sac', 'sacs'],
  pack: ['pack', 'packs', 'paquet', 'paquets'],
  package: ['package', 'packages', 'paquet', 'paquets'],
  packet: ['packet', 'packets', 'sachet', 'sachets'],
  container: ['container', 'containers', 'contenant', 'contenants'],
  tube: ['tube', 'tubes', 'tube', 'tubes'],
  bunch: ['bunch', 'bunches', 'botte', 'bottes'],
  head: ['head', 'heads', 'tête', 'têtes'],
  loaf: ['loaf', 'loaves', 'pain', 'pains'],
  slice: ['slice', 'slices', 'tranche', 'tranches'],
  dozen: ['dozen', 'dozen', 'douzaine', 'douzaines'],
  portion: ['portion', 'portions', 'portion', 'portions'],
  serving: ['portion', 'portions', 'portion', 'portions'],
  block: ['block', 'blocks', 'bloc', 'blocs'],
  tray: ['tray', 'trays', 'barquette', 'barquettes'],
}

const FRACTIONS: Record<number, string> = { 0.25: '¼', 0.5: '½', 0.75: '¾' }

// As stored by the AI ("pcs") or typed by hand in either language ("pots", "boîte").
const COUNT_WORDS = new Set([...Object.entries(COUNT_UNITS).flatMap(([key, words]) => [key, ...words]), 'servings', 'doz', 'boite', 'boites'])

// Other spellings of one count unit.
const SAME_UNIT: Record<string, string> = { piece: 'pc', package: 'pack', servings: 'portion', doz: 'dozen' }
const plain = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '')

/**
 * Which count units a written one can mean, in either language: "cans" and "conserve" are a can,
 * "pot" a jar or a tub, "boîte" a box or a can. None for a unit that isn't a count.
 */
export function countUnitKeys(unit: string): string[] {
  const written = plain(unit.trim().toLowerCase())
  const keys = Object.entries(COUNT_UNITS)
    .filter(([key, forms]) => [key, ...forms].some((w) => plain(w) === written))
    .map(([, forms]) => forms[0])
  if (written === 'boite' || written === 'boites') keys.push('can')
  if (SAME_UNIT[written]) keys.push(SAME_UNIT[written])
  return keys.map((k) => SAME_UNIT[k] ?? k)
}

/** A unit that counts things (none, "pcs", "can", "pot"…), not a weight or a volume. */
export function isCountUnit(unit: string | null): boolean {
  return !unit?.trim() || COUNT_WORDS.has(unit.trim().toLowerCase())
}

/** A unit as the phone shows it: "bottle" is "bouteilles" for 2 in French; others unchanged. */
export function unitLabel(unit: string | null, quantity: number | null, locale: string): string {
  if (!unit) return ''
  const key = unit.trim().toLowerCase()
  const forms = COUNT_UNITS[key] ?? COUNT_UNITS[key.replace(/(es|s)$/, '')] ?? COUNT_UNITS[key.replace(/s$/, '')]
  if (!forms) return unit
  // English is plural above 1 ("1 ½ bags"), French from 2 ("1 ½ sac").
  const several = quantity !== null && (locale.startsWith('fr') ? Math.abs(quantity) >= 2 : Math.abs(quantity) > 1)
  return locale.startsWith('fr') ? forms[several ? 3 : 2] : forms[several ? 1 : 0]
}

/** The unit as the form shows it, to be read and changed: "conserve" for "can" in French. */
export function unitText(unit: string | null, locale: string): string {
  return locale.startsWith('fr') ? unitLabel(unit, 1, locale) : (unit ?? '')
}

/**
 * The unit to save for what the form holds: the one stored (or suggested) when the text still says
 * it, the code of a French count unit that can only mean one ("conserves" is "can"), else as typed:
 * "boîte" is a box or a can, "pot" a jar or a tub.
 */
export function unitFromText(text: string, was: string | null, locale: string): string | null {
  const typed = text.trim()
  if (!typed) return null
  if (!locale.startsWith('fr')) return typed
  if (was && [1, 2].some((n) => unitLabel(was, n, locale).toLowerCase() === typed.toLowerCase())) return was
  const keys = [...new Set(countUnitKeys(typed))]
  return keys.length === 1 ? (keys[0] === 'pc' ? 'pcs' : keys[0]) : typed
}

export function formatQuantity(item: Pick<InventoryItem, 'quantity' | 'unit'>, locale: string): string {
  const number = (n: number) => new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(n)
  let q = item.quantity === null ? '' : number(item.quantity)
  // Things that are counted: "½ block", "1 ½ bags". Weights and volumes stay "0.5 kg".
  const part = item.quantity !== null && item.quantity > 0 && isCountUnit(item.unit) ? FRACTIONS[item.quantity % 1] : undefined
  if (item.quantity !== null && part) q = item.quantity < 1 ? part : `${number(Math.floor(item.quantity))} ${part}`
  return [q, unitLabel(item.unit, item.quantity, locale)].filter(Boolean).join(' ')
}
