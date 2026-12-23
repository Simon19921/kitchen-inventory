// The substitutes offered for an ingredient (owner request 2026-12-23): the AI's own, a table of
// usual swaps, and the household's food of the same kind. No AI request is made to list them.
import { anyFood, foodsOfKind, kindOfFood, type AnyFood } from './anyFood'
import { guessCategory } from './guessCategory'
import { fold } from './proposals'
import { pastDate, sameFood } from './recipes'
import { metricQuantity } from './metric'
import { scaleQuantity, scaleRecipe } from './scale'
import { normalizeFoodName } from './shelfLife'
import { COOKED_BEANS, SWAPS, type Swap, type SwapEntry } from './substitutes.table'
import { EDIT_REQUEST_MAX, type Category, type InventoryItem, type Recipe, type RecipeIngredient } from '../services/types'

export type Substitute = {
  name: string
  /** The amount for this recipe; null when it isn't a simple multiple. */
  quantity: string | null
  note: string | null
  /** The household's item, when it has it. */
  have: InventoryItem | null
  ratio: number | null
  /** From the table or the household's food: can be swapped on the phone without the AI. */
  local: boolean
}

const MAX_SUBSTITUTES = 8

const words = (s: string) => normalizeFoodName(s).split(' ').filter(Boolean)
const wordSet = (s: string) => new Set(words(s))

/** Words that say only the state, the cut or the fat content, not which food. Words that make
 *  another food ("glace", "coco", "arachide", "poudre", "moulu") are not here. */
const SAYS_STATE = wordSet(
  'fresh freshly frozen organic large small medium extra unsalted salted melted softened chopped finely roughly thinly diced grated minced sliced shredded cubed cubes cold warm hot cooked ripe whole lean boneless skinless skim partly skimmed homogenized room temperature at old sharp mild aged ' +
    'frais fraiche congelé surgelé bio biologique gros grosse petit petite moyen moyenne non sans salé salée sel peau os désossé désossée fondu fondue ramolli mou haché hachée coupé coupée en dés cube morceaux lanières tranches tranché émincé râpé râpée cuit cuite mûr mûre entier entière écrémé partiellement homogénéisé température ambiante vieilli fort doux maigre',
)

const INDEX = new Map<string, SwapEntry>(SWAPS.flatMap((entry) => entry.names.map((n) => [normalizeFoodName(n), entry] as const)))

/** The table's entry for a name: the whole name, else with as few state words (or numbers, as in
 *  "2 %") left out as possible. Strict: "peanut butter" is not butter. */
function entryFor(name: string): SwapEntry | null {
  const all = words(name)
  const loose = all.flatMap((w, i) => (SAYS_STATE.has(w) || /^\d+$/.test(w) ? [i] : [])).slice(0, 8)
  let found: { entry: SwapEntry; dropped: number } | null = null
  for (let mask = 0; mask < 1 << loose.length; mask++) {
    const dropped = loose.filter((_, bit) => mask & (1 << bit))
    if (found && dropped.length >= found.dropped) continue
    const entry = INDEX.get(all.filter((_, i) => !dropped.includes(i)).join(' '))
    if (entry) found = { entry, dropped: dropped.length }
  }
  return found?.entry ?? null
}

/** Words that make another food of the same main word: "dried basil" is not "basil" here, nor
 *  "almond butter" butter, whatever the shelf-life table says about how long they keep. */
const ANOTHER_FOOD = wordSet(
  'dried séché séchée sec sèche powder poudre ground moulu lactose sweet douce green vert brown smoked fumé evaporated évaporé greek grec paste pâte sauce coconut coco soy soya oat avoine almond amande peanut arachide oil huile cream crème butter beurre milk lait juice jus broth bouillon flour farine cheese fromage vinegar vinaigre wine vin',
)
const marks = (s: string) => words(s).filter((w) => ANOTHER_FOOD.has(w)).sort().join(' ')
const same = (a: string, b: string) => marks(a) === marks(b) && sameFood(a, b)
const itemNames = (i: InventoryItem) => [i.name, i.canonicalName === 'leftovers' ? null : i.canonicalName].filter((n): n is string => Boolean(n))

/** Meat or fish: the time and the safe temperature depend on it, so only the AI swaps it. */
export function isMeatOrFish(name: string): boolean {
  const n = fold(name)
  if (/\b(broth|stock|bouillon|seasoning|assaisonnement|sauce|soup|soupe)\b/.test(n)) return false
  const any = anyFood(name)
  if (any === 'meat' || any === 'poultry' || any === 'fish' || any === 'protein') return true
  const category = guessCategory(name)
  return (
    category === 'meat' ||
    category === 'seafood' ||
    /\b(meat|viande|poultry|volaille|chicken|poulet|turkey|dinde|dindon|duck|canard|pork|porc|beef|boeuf|veal|veau|lamb|agneau|fish|poisson|seafood|sausage|saucisse|bacon|pancetta|ham|jambon|prosciutto|salami|burger|meatball|boulette)s?\b/.test(n)
  )
}

const dried = (n: string) => /\b(dried|dry|seche|sechee|seches|sechees|sec)\b/.test(n)

/** A few spoonfuls at most ("2 tbsp", "30 ml", "15 g"). */
function isSpoonfuls(quantity: string | null): boolean {
  const q = fold(quantity)
  if (/\b(tsp|tbsp|teaspoons?|tablespoons?|c\.? a (the|soupe|cafe|table)|cuilleres?)\b/.test(q)) return true
  const small = /^(\d+)\s*(ml|g)\b/.exec(q)
  return small !== null && Number(small[1]) <= 60
}

/** The kind whose household food can stand in, or null. Vegetables and fruit never: a carrot is
 *  no lettuce. Cured meat, soft cheeses, flours and the like only have the table. */
function swapKind(name: string, known?: Category): AnyFood | null {
  const n = fold(name)
  const category = known ?? guessCategory(name) ?? (/\b(dinde|dindon|poultry)\b/.test(n) ? 'meat' : null)
  const kind = kindOfFood(name, category)
  if (!kind || kind === 'broth') return kind
  if (/\b(flour|farine|extract|extrait|essence|paste|pate|pesto|powder|poudre|sauce|soup|soupe|juice|jus|syrup|sirop|milk|lait|seasoning|assaisonnement|oil|huile|butter|beurre|salt|sel|vinegar|vinaigre)\b/.test(n)) return null
  if (kind === 'cheese' && /\b(cottage|ricotta|mascarpone|cream|creme)\b/.test(n)) return null
  if ((kind === 'meat' || kind === 'poultry' || kind === 'fish') && /\b(bacon|pancetta|ham|jambon|prosciutto|salami|pepperoni|sausages?|saucisses?|hot dogs?|deli|smoked|fumee?s?|cretons|pate|canned|conserve|anchov\w*|anchois|caviar|surimi)\b/.test(n)) return null
  return kind
}

/**
 * What can replace an ingredient of this recipe: what the household has first, then the rest in
 * the table's order. Never the ingredient itself, a food the recipe already has, a disliked food
 * or food past its date. `disliked`: the names of the household's foods it doesn't like.
 */
export function substitutesFor(
  ingredient: RecipeIngredient,
  recipe: Recipe,
  items: InventoryItem[],
  disliked: readonly string[],
  language: 'en' | 'fr',
): Substitute[] {
  // "Meat", "cheese": the card asks which one instead (WhichFood).
  if (ingredient.status === 'staple' || anyFood(ingredient.name)) return []
  const usable = items.filter((i) => i.status === 'ok' && !pastDate(i))
  const entry = entryFor(ingredient.name)
  const others = recipe.ingredients.filter((g) => g !== ingredient).map((g) => g.name)
  const dislikes = disliked.map(wordSet).filter((d) => d.size > 0)
  const baking = recipe.tags?.dish === 'baking'
  const allowed = (...names: string[]) =>
    !names.some((n) => same(n, ingredient.name) || others.some((x) => same(n, x))) &&
    !names.some((n) => dislikes.some((d) => [...d].every((w) => wordSet(n).has(w))))
  const has = (...names: string[]) => usable.find((i) => itemNames(i).some((x) => names.some((n) => same(n, x)))) ?? null
  const amount = (ratio: number | null) => {
    if (ratio === null) return null
    const q = scaleQuantity(ingredient.quantity, ratio)
    // No number to multiply ("a cup"): better no amount than the wrong one.
    return ratio !== 1 && q === ingredient.quantity ? null : q
  }

  const list: Substitute[] = []
  const add = (s: Substitute) => {
    if (!list.some((x) => same(x.name, s.name))) list.push(s)
  }
  const fits = (s: Swap) => !s.only || (s.only === 'baking' ? baking : !baking && isSpoonfuls(ingredient.quantity))
  if (entry && (!entry.only || baking)) {
    for (const s of entry.options.filter(fits)) {
      if (!allowed(s.en, s.fr)) continue
      const ratio = s.ratio ?? null
      add({ name: s[language], quantity: amount(ratio), note: s.note?.[language] ?? null, have: has(s.en, s.fr), ratio, local: true })
    }
  }
  const own = ingredient.substitute?.name
  if (own && allowed(own) && !(entry && entryFor(own) === entry) && !(entry?.only && !baking)) {
    const have = has(own)
    // The table's line says the same food with its amount: keep that one.
    const listed = list.some((x) => same(x.name, own) || (entryFor(x.name) !== null && entryFor(x.name) === entryFor(own)))
    if (!listed) add({ name: own, quantity: null, note: null, have, ratio: null, local: have !== null })
  }
  // Dry beans each have their own soaking and cooking time.
  const itsKind = swapKind(ingredient.name)
  const kind = itsKind === 'beans' && dried(fold(ingredient.name)) ? null : itsKind
  if (kind) {
    const food = [...foodsOfKind(kind, usable), ...(kind === 'poultry' ? foodsOfKind('meat', usable) : [])]
    const mixes = kind === 'herbs' || kind === 'beans'
    for (const item of food) {
      if (swapKind(item.name, item.category) === null) continue
      if (mixes && dried(fold(item.name)) !== dried(fold(ingredient.name))) continue
      if (!allowed(...itemNames(item)) || (entry && entryFor(item.name) === entry)) continue
      const listed = list.find((x) => x.have?.id === item.id || same(x.name, item.name))
      // The household's own name for it.
      if (listed) Object.assign(listed, { name: item.name, have: item })
      else add({ name: item.name, quantity: amount(1), note: kind === 'beans' ? COOKED_BEANS[language] : null, have: item, ratio: 1, local: true })
    }
  }
  return [...list.filter((s) => s.have), ...list.filter((s) => !s.have)].slice(0, MAX_SUBSTITUTES)
}

/** The substitutes of each ingredient, at the servings shown. `recipe` is as written, so the
 *  amounts here are the ones the card shows once swapped; `metric`: shown in metric. */
export function recipeSubstitutes(recipe: Recipe, servings: number, metric: boolean, items: InventoryItem[] | null, disliked: readonly string[], language: 'en' | 'fr'): Substitute[][] {
  const written = scaleRecipe(recipe, servings)
  return written.ingredients.map((g) => {
    const list = substitutesFor(g, written, items ?? [], disliked, language)
    return metric ? list.map((s) => ({ ...s, quantity: metricQuantity(s.quantity, language) })) : list
  })
}

/** The request for the AI change. Long names are cut, never the rules. */
export function replaceRequest(t: (key: string, values: Record<string, string>) => string, from: string, to: string, amount: string | null): string {
  const about = amount ? t('substitute.requestAbout', { amount: amount.slice(0, 30) }) : ''
  const room = EDIT_REQUEST_MAX - t('substitute.request', { from: '', to: '', about }).length
  const half = Math.floor(room / 2)
  // A short name leaves its share to the other.
  const cut = (name: string, other: string) => name.slice(0, Math.max(half, room - other.length)).trim()
  return t('substitute.request', { from: cut(from, to), to: cut(to, from), about })
}
