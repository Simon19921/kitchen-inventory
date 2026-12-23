// The substitutes offered for an ingredient (owner request 2026-12-23): the AI's own, a table of
// usual swaps, and the household's food of the same kind. No AI request is made to list them.
import { anyFood, foodsOfKind, kindOfFood } from './anyFood'
import { guessCategory } from './guessCategory'
import { fold } from './proposals'
import { isLeftovers, pastDate, sameFood } from './recipes'
import { metricQuantity } from './metric'
import { remember } from './remember'
import { scaleQuantity, scaleRecipe } from './scale'
import { normalizeFoodName } from './shelfLife'
import { SWAPS, type Swap, type SwapEntry } from './substitutes.table'
import { EDIT_REQUEST_MAX, type Category, type InventoryItem, type Recipe, type RecipeIngredient } from '../services/types'

export type Substitute = {
  name: string
  /** The amount for this recipe; null when it isn't a simple multiple. */
  quantity: string | null
  note: string | null
  /** The household's item, when it has it. */
  have: InventoryItem | null
  ratio: number | null
  /** Safe to swap on the phone when the AI can't be reached: usual swaps of the table, never meat,
   *  fish, eggs or beans, whose cooking changes. */
  local: boolean
}

const MAX_SUBSTITUTES = 6

const words = remember((s: string): readonly string[] => normalizeFoodName(s).split(' ').filter(Boolean))
const wordSet = remember((s: string): ReadonlySet<string> => new Set(words(s)))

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
const marks = remember((s) => words(s).filter((w) => ANOTHER_FOOD.has(w)).sort().join(' '))
const same = (a: string, b: string) => marks(a) === marks(b) && sameFood(a, b)
const itemNames = (i: InventoryItem) => [i.name, i.canonicalName].filter((n): n is string => Boolean(n))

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

const EGGS = /\b(eggs?|oeufs?)\b/
const BEANS = /\b(beans?|lentils?|chickpeas?|haricots?|lentilles?|pois chiches?|feves?|legumineuses?)\b/
/** Dry or raw beans ("haricots rouges secs"): hours of soaking and cooking, never a quick swap. */
const isDryBeans = remember((name) => BEANS.test(fold(name)) && /\b(dried|dry|raw|uncooked|sec|secs|seche|seches|sechee|sechees|crus?|crues?|a cuire)\b/.test(fold(name)))

/** The cooking or the safety depends on it: only the AI swaps it. */
const needsAi = (...foods: string[]) => foods.some((n) => isMeatOrFish(n) || EGGS.test(fold(n)) || BEANS.test(fold(n)))

/** Not what their words say. */
const NOT_THAT = /\b(frozen yogh?o?urt|yogh?o?urt glace|petits? suisses?)\b/

const CHEESES = wordSet('cheese fromage cheddar mozzarella parmesan feta brie gouda gruyere swiss suisse provolone havarti bocconcini camembert emmental oka jarlsberg monterey jack colby romano asiago manchego edam raclette marbled marbré white blanc yellow jaune orange block bloc shredded')
const PASTAS = wordSet('spaghetti spaghettini penne macaroni fusilli rotini linguine linguini fettuccine farfalle rigatoni tagliatelle orzo pasta noodle nouille vermicelli short long whole wheat courte longue de blé entier')
/** Every word is of the kind or says its state: "penne", not "pasta water". */
const only = (name: string, kind: ReadonlySet<string>) => words(name).every((w) => kind.has(w) || SAYS_STATE.has(w) || /^\d+$/.test(w))

/** The kind whose household food can stand in: cheeses, pasta, and cuts of meat or fish. The rest
 *  has the table only: "green beans" are no beans, and rosemary is no basil. */
function swapKind(name: string, known?: Category): 'cheese' | 'pasta' | 'meat' | 'fish' | null {
  const n = fold(name)
  const category = known ?? guessCategory(name) ?? (/\b(dinde|dindon|poultry)\b/.test(n) ? 'meat' : null)
  const kind = kindOfFood(name, category)
  if (kind === 'cheese') return only(name, CHEESES) ? kind : null
  if (kind === 'pasta') return only(name, PASTAS) ? kind : null
  if (kind !== 'meat' && kind !== 'poultry' && kind !== 'fish') return null
  if (/\b(flour|farine|paste|pate|patees?|powder|poudre|sauce|soup|soupe|seasoning|assaisonnement|broth|stock|bouillon|fat|gras|bones?)\b/.test(n)) return null
  if (/\b(bacon|pancetta|ham|jambon|prosciutto|salami|pepperoni|sausages?|saucisses?|merguez|boudin|hot dogs?|deli|smoked|fumee?s?|cretons|canned|conserve|anchov\w*|anchois|caviar|surimi|nuggets?|croquettes?|breaded|panee?s?|burgers?|meatballs?|boulettes?|meatloaf|pain de viande|pies?|tourtieres?|liver|foie)\b/.test(n)) return null
  return kind === 'fish' ? 'fish' : 'meat'
}

/** Ground for ground and cooked for cooked: chicken breasts don't make tacos of ground beef. */
const form = (name: string) => [/\b(ground|minced|hachee?s?)\b/, /\b(cooked|cuite?s?|rotisserie|roti|effilochee?|pulled)\b/].map((r) => r.test(fold(name))).join()

/** A few spoonfuls at most ("2 tbsp", "30 ml", "15 g"). */
function isSpoonfuls(quantity: string | null): boolean {
  const q = fold(quantity)
  if (/\b(tsp|tbsp|teaspoons?|tablespoons?|c\.? a (the|soupe|cafe|table)|cuilleres?)\b/.test(q)) return true
  const small = /^(\d+)\s*(ml|g)\b/.exec(q)
  return small !== null && Number(small[1]) <= 60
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
  if (NOT_THAT.test(fold(ingredient.name)) || isDryBeans(ingredient.name)) return []
  const usable = items.filter((i) => i.status === 'ok' && !isLeftovers(i) && !pastDate(i) && !itemNames(i).some(isDryBeans))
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
      const have = has(s.en, s.fr)
      const local = !needsAi(ingredient.name, s.en) && have?.category !== 'meat' && have?.category !== 'seafood'
      add({ name: s[language], quantity: amount(ratio), note: s.note?.[language] ?? null, have, ratio, local })
    }
  }
  const own = ingredient.substitute?.name
  if (own && allowed(own) && !(entry && entryFor(own) === entry) && !(entry?.only && !baking)) {
    const have = has(own)
    // The table's line says the same food with its amount: keep that one.
    const listed = list.some((x) => same(x.name, own) || (entryFor(x.name) !== null && entryFor(x.name) === entryFor(own)))
    if (!listed) add({ name: own, quantity: null, note: null, have, ratio: null, local: false })
  }
  const kind = swapKind(ingredient.name)
  if (kind) {
    for (const item of foodsOfKind(kind, usable)) {
      if (swapKind(item.name, item.category) !== kind || form(item.name) !== form(ingredient.name)) continue
      if (!allowed(...itemNames(item)) || (entry && entryFor(item.name) === entry)) continue
      const listed = list.find((x) => x.have?.id === item.id || same(x.name, item.name))
      // The household's own name for it.
      if (listed) Object.assign(listed, { name: item.name, have: item })
      else add({ name: item.name, quantity: amount(1), note: null, have: item, ratio: 1, local: false })
    }
  }
  return [...list.filter((s) => s.have), ...list.filter((s) => !s.have)].slice(0, MAX_SUBSTITUTES)
}

/** The ingredient a replaced line first had, its amount as written, and for how many servings. */
export type Origin = { ingredient: RecipeIngredient; servings: number }

/** The original ingredient at the servings shown. */
export const originAt = (o: Origin, servings: number): RecipeIngredient =>
  o.servings > 0 && servings > 0 ? { ...o.ingredient, quantity: scaleQuantity(o.ingredient.quantity, servings / o.servings) } : o.ingredient

/** Where each line of a changed recipe comes from: lines of the same name keep what they had. The
 *  replaced one is the new line named like the food chosen, else the only new line; when the
 *  answer doesn't make it clear, none is marked. */
export function carryOrigins(before: RecipeIngredient[], origins: (Origin | null)[], after: RecipeIngredient[], swapped?: { food: string; origin: Origin }): (Origin | null)[] {
  const left = before.map((g, i) => ({ name: fold(g.name), origin: origins[i] ?? null }))
  const carried = after.map((g) => {
    const at = left.findIndex((x) => x.name === fold(g.name))
    return at < 0 ? undefined : left.splice(at, 1)[0].origin
  })
  const fresh = carried.flatMap((o, i) => (o === undefined ? [i] : []))
  const target = swapped && (fresh.find((i) => same(after[i].name, swapped.food)) ?? (fresh.length === 1 ? fresh[0] : undefined))
  return carried.map((o, i) => (swapped && i === target && !same(after[i].name, swapped.origin.ingredient.name) ? swapped.origin : (o ?? null)))
}

/** For a line already replaced: the original ingredient first, then its other substitutes, with
 *  the amounts worked out from the original's. */
function substitutesOfReplaced(index: number, original: RecipeIngredient, recipe: Recipe, items: InventoryItem[], disliked: readonly string[], language: 'en' | 'fr'): Substitute[] {
  const now = recipe.ingredients[index]
  const asBefore = { ...recipe, ingredients: recipe.ingredients.map((g, i) => (i === index ? original : g)) }
  const others = substitutesFor(original, asBefore, items, disliked, language).filter((s) => !same(s.name, now.name) && !(s.have && s.have.id === now.itemId))
  const have = items.find((i) => i.status === 'ok' && !isLeftovers(i) && !pastDate(i) && itemNames(i).some((n) => same(n, original.name))) ?? null
  const back: Substitute = { name: original.name, quantity: original.quantity, note: null, have, ratio: 1, local: !needsAi(original.name) }
  return [back, ...others].map((s) => ({ ...s, local: s.local && !needsAi(now.name) }))
}

/** Keeps "250 g" on one line. */
const glued = (q: string | null) => q && q.replace(/([\d\u00bc-\u00be\u2150-\u215e])\s+(?=[^\s(])/g, '$1\u00a0')

/** The substitutes of each ingredient, with the amounts at the servings shown; `metric`: shown in
 *  metric, as on the card; `origins`: what the lines already replaced first had. */
export function recipeSubstitutes(recipe: Recipe, servings: number, metric: boolean, items: InventoryItem[] | null, disliked: readonly string[], language: 'en' | 'fr', origins: (Origin | null)[] = []): Substitute[][] {
  const written = scaleRecipe(recipe, servings)
  return written.ingredients.map((g, i) => {
    const origin = origins[i]
    const list = origin
      ? substitutesOfReplaced(i, originAt(origin, servings), written, items ?? [], disliked, language)
      : substitutesFor(g, written, items ?? [], disliked, language)
    return list.map((s) => ({ ...s, quantity: glued(metric ? metricQuantity(s.quantity, language) : s.quantity) }))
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
