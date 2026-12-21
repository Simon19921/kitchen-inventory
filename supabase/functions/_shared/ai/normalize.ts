// Turns raw model output into what the app shows on the review screen. The model's ids are
// never trusted: every id must exist in the household's inventory. Low confidence always
// produces a question (Development Plan section 5: below 0.6).
import type { InventoryContextItem } from './provider.ts'
import type { Action, Category, ChangeOut, RemovedAs, DetectedItemOut, ItemCheck, ItemToCheck, Language, Location, PhotoSource, TranslatedName } from './schemas.ts'

export const QUESTION_BELOW = 0.6

export type ProposedItem = {
  name: string
  canonicalName: string
  category: Category
  quantity: number | null
  unit: string | null
  location: Location
  confidence: number
  couldFreeze: boolean
  /** Set when the user must answer before saving. */
  question: string | null
  choices: string[]
  /** Existing item this updates instead of adding a duplicate. */
  matchId: string | null
  photo: number
  /** Where the item is in its photo, [ymin, xmin, ymax, xmax] from 0 to 1000, when the AI gave it
   *  (with questions): the app zooms on it. */
  box?: [number, number, number, number]
  /** From a photo of groceries (M6) or a receipt: the amount adds to the matched item instead of replacing it. */
  bought: boolean
  /** From a receipt: the price paid, for one package or per kg. */
  price?: { amount: number; per: 'item' | 'kg' }
  /** The brand read on the package, if any (the app checks package sizes with it). */
  brand?: string
  /** True when the amount was read on the package, false when the AI estimated it. */
  amountRead?: boolean
}

export type ProposedChange = {
  action: Action
  itemId: string | null
  /** Several items could match: the user picks one. */
  candidateIds: string[]
  name: string
  canonicalName: string
  category: Category
  quantity: number | null
  unit: string | null
  location: Location | null
  confidence: number
  question: string | null
  /** remove/move/update that matches nothing in the inventory. */
  unmatched: boolean
  /** remove: eaten or used up, or thrown out (counted for the month); null when not said. */
  removedAs: RemovedAs | null
}

const FALLBACK: Record<Language, { isThis: (n: string) => string; which: (n: string) => string; notFound: (n: string) => string }> = {
  en: {
    isThis: (n) => `Is this “${n}”?`,
    which: (n) => `Which “${n}” do you mean?`,
    notFound: (n) => `“${n}” is not in the inventory. Check the name.`,
  },
  'fr-CA': {
    isThis: (n) => `Est-ce bien « ${n} »?`,
    which: (n) => `De quel « ${n} » s’agit-il?`,
    notFound: (n) => `« ${n} » n’est pas dans l’inventaire. Vérifiez le nom.`,
  },
}

const key = (s: string | null | undefined) => (s ?? '').trim().toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '')

/** Inventory items that are the same food: same canonical key, or same name. */
function sameFood(inventory: InventoryContextItem[], canonical: string, name: string): InventoryContextItem[] {
  const c = key(canonical)
  const n = key(name)
  return inventory.filter((i) => (i.canonicalName && key(i.canonicalName) === c) || key(i.name) === n)
}

/**
 * `sources` says what each photo shows, in order. A photo of a place matches items in that place.
 * A photo of groceries matches the same food in any place (the one in the proposed place first),
 * and the item then goes where that food already is, since the purchase adds to it.
 */
export function normalizeDetected(raw: DetectedItemOut[], inventory: InventoryContextItem[], language: Language, sources: readonly PhotoSource[]): ProposedItem[] {
  const byId = new Map(inventory.map((i) => [i.id, i]))
  const seen = new Set<string>()
  // An inventory item is updated by one detected item at most; the others are added as new.
  const matched = new Set<string>()
  const out: ProposedItem[] = []
  for (const r of raw) {
    // Same product named twice (from two photos): keep one. Different products with the same
    // simple name ("Milk 2%", "Skim milk") both stay.
    const dedupe = `${key(r.name)}|${r.location}`
    if (seen.has(dedupe)) continue
    seen.add(dedupe)

    const photo = Math.min(r.photo, Math.max(0, sources.length - 1))
    const receipt = sources[photo] === 'receipt'
    const bought = sources[photo] === 'groceries' || receipt
    const given = r.match_id ? byId.get(r.match_id) : undefined
    let matchId = given && (bought || given.location === r.location) && !matched.has(given.id) ? given.id : null
    if (!matchId) {
      const same = sameFood(inventory, r.canonical_name, r.name)
      const here = same.filter((i) => i.location === r.location)
      const pick = here.length === 1 ? here[0] : bought && here.length === 0 && same.length === 1 ? same[0] : undefined
      if (pick && !matched.has(pick.id)) matchId = pick.id
    }
    if (matchId) matched.add(matchId)
    const location = bought && matchId ? byId.get(matchId)!.location : r.location
    const choices = r.choices.filter((c, i, all) => all.indexOf(c) === i).slice(0, 4)
    const unsure = r.confidence < QUESTION_BELOW
    out.push({
      name: r.name,
      canonicalName: key(r.canonical_name),
      category: r.category,
      quantity: r.quantity ?? null,
      unit: r.unit ?? null,
      location,
      confidence: r.confidence,
      couldFreeze: r.could_freeze,
      question: r.question ?? (unsure ? FALLBACK[language].isThis(r.name) : null),
      choices: unsure && choices.length === 0 ? [r.name] : choices,
      matchId,
      photo,
      ...(r.box_2d ? { box: r.box_2d.map(Math.round) as [number, number, number, number] } : {}),
      bought,
      ...(receipt && r.price ? { price: { amount: Math.round(r.price * 100) / 100, per: r.price_per ?? 'item' } } : {}),
      ...(r.brand ? { brand: r.brand } : {}),
      ...(r.amount_read !== undefined ? { amountRead: r.amount_read } : {}),
    })
  }
  return out
}

export function normalizeChanges(raw: ChangeOut[], inventory: InventoryContextItem[], language: Language): ProposedChange[] {
  const ids = new Set(inventory.map((i) => i.id))
  return raw.map((r) => {
    let itemId = r.item_id && ids.has(r.item_id) ? r.item_id : null
    let candidateIds = r.candidate_ids.filter((id, i, all) => ids.has(id) && all.indexOf(id) === i)
    let question = r.question ?? null
    let unmatched = false
    const needsItem = r.action !== 'add'

    if (!itemId && candidateIds.length === 1) {
      itemId = candidateIds[0]
      candidateIds = []
    }
    // Every leftover shares the "leftovers" key: one is never another dish's leftovers.
    const newLeftovers = r.action === 'add' && r.category === 'leftovers'
    if (!itemId && candidateIds.length === 0 && !newLeftovers) {
      const same = sameFood(inventory, r.canonical_name, r.name)
      if (same.length === 1 && (needsItem || same[0].location === (r.location ?? same[0].location))) itemId = same[0].id
      else if (same.length > 1 && needsItem) candidateIds = same.map((i) => i.id)
    }
    if (itemId) candidateIds = []
    if (needsItem && !itemId && candidateIds.length === 0) {
      unmatched = true
      question = question ?? FALLBACK[language].notFound(r.name)
    }
    if (candidateIds.length > 1) question = question ?? FALLBACK[language].which(r.name)
    if (!question && r.confidence < QUESTION_BELOW) question = FALLBACK[language].isThis(r.name)
    // A question the user has nothing to answer about is noise once the item is resolved.
    if (itemId && r.confidence >= QUESTION_BELOW) question = null

    // New leftovers (2026-12-21) get the leftovers keeping time and are counted in portions, as
    // the app's own leftovers are, whatever the dish is called.
    const leftovers = r.action === 'add' && !itemId && r.category === 'leftovers'
    return {
      action: r.action,
      itemId,
      candidateIds,
      name: r.name,
      canonicalName: leftovers ? 'leftovers' : key(r.canonical_name),
      category: r.category,
      quantity: r.quantity ?? null,
      unit: leftovers && (!r.unit || /^(portions?|pcs?|servings?)$/i.test(r.unit)) ? 'portion' : (r.unit ?? null),
      location: r.location ?? null,
      confidence: r.confidence,
      question,
      unmatched,
      removedAs: r.action === 'remove' ? (r.removed_as ?? null) : null,
    }
  })
}

/** Translations the app can offer: a name sent (by its number), once, and different from it. */
export function normalizeTranslations(raw: TranslatedName[], names: string[]): TranslatedName[] {
  const fold = (s: string) => s.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim()
  const seen = new Set<number>()
  return raw.filter((t) => {
    if (t.i >= names.length || seen.has(t.i)) return false
    seen.add(t.i)
    return fold(t.name) !== fold(names[t.i])
  }).map((t) => ({ i: t.i, name: t.name.replace(/\s+/g, ' ').trim() }))
}

/** What the rename check suggests: only what differs from the item, null when nothing does. */
export type CheckSuggestion = { category?: Category; quantity?: number; unit?: string; why?: string }

/** The app's typography: the curly apostrophe between letters ("n'a" → "n’a"). */
export const curlyApostrophes = (s: string) => s.replace(/(\p{L})'(?=\p{L})/gu, '$1’')

export function normalizeCheck(raw: ItemCheck, item: ItemToCheck): CheckSuggestion | null {
  const out: CheckSuggestion = {}
  // "other" is no better than what the person has.
  if (raw.category !== item.category && raw.category !== 'other') out.category = raw.category
  if (!raw.quantity_ok && raw.quantity !== undefined) {
    const sameUnit = (raw.unit ?? '').toLowerCase() === (item.unit ?? '').toLowerCase()
    if (raw.quantity !== item.quantity || !sameUnit) {
      out.quantity = raw.quantity
      if (raw.unit) out.unit = raw.unit
    }
  }
  if (out.category === undefined && out.quantity === undefined) return null
  if (raw.why) out.why = curlyApostrophes(raw.why)
  return out
}
