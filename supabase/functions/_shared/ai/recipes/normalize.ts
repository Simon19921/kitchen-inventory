// Checks the AI's recipes in code before the app sees them: ingredients marked "have" must be
// real inventory items, filters and hidden recipes are enforced, and duplicates are dropped.
import type { RecipeInventoryItem } from './prompts.ts'
import type { Cuisine, Difficulty, Dish, Main, MealType, Method, RecipeOut, Section } from './schemas.ts'
import { foodKey, titleKey } from './sites.ts'

export type IngredientStatus = 'have' | 'missing' | 'staple'

/** A recipe as the app receives it (camelCase). */
export type Recipe = {
  title: string
  mealType: MealType
  minutes: number
  difficulty: Difficulty
  servings: number
  ingredients: {
    name: string
    quantity: string | null
    status: IngredientStatus
    itemId: string | null
    /** A missing ingredient's replacement (M7), with the inventory item when the household has it. */
    substitute?: { name: string; itemId: string | null }
  }[]
  steps: string[]
  /** Default suggestions with favorites (M7): which section it belongs to. */
  section?: Section
  /** Only for a recipe found with Google Search: the site and Google's link to the page. */
  source: { site: string; url: string } | null
  /** A recipe the user copied (text) or photographed, read by the AI (2026-12-19). */
  copied?: 'text' | 'photo'
  /** How recipe sites sort recipes (2026-12-21), as the AI tagged it; meatless is also checked
   *  against the ingredient names. Missing on answers made before. */
  tags?: RecipeTags
  /** Chef Popote's tip (2026-12-21). */
  tip?: string
}

export type RecipeTags = { cuisine?: Cuisine; main?: Main; dish?: Dish; methods: Method[]; meatless: boolean }

export type RecipeFilters = {
  mealType: MealType
  /** Recipes of another meal type are dropped (suggestions, ready-made prompts, chosen items). */
  mealFixed: boolean
  maxMinutes?: number
  difficulties?: Difficulty[]
  /** Today in Québec, YYYY-MM-DD: food expired before it is never "have". */
  today?: string
  /** Title keys of the household's hidden recipes (all of them). */
  hiddenKeys: Set<string>
  /** Chosen ingredients: each recipe must use all of them. */
  mustUse?: string[]
  /** Title keys of the favorites: pinned already, never suggested again in the sections. */
  favoriteKeys?: Set<string>
  /** No cooking: recipes whose steps use heat (other than the microwave or toaster) are dropped. */
  noCook?: boolean
  /** Any of these (2026-12-21); a recipe without the tag is dropped when the filter is set. */
  cuisines?: Cuisine[]
  mains?: Main[]
  dishes?: Dish[]
  methods?: Method[]
  /** No meat, poultry or fish: the tag and the ingredient names. */
  meatless?: boolean
}

// Whole words only, accents included (\b in JavaScript knows only a to z).
const words = (alternatives: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${alternatives})(?![\\p{L}\\p{N}])`, 'iu')

// What the microwave and the toaster may do: taken out of a step before it is checked.
const ALLOWED_HEAT = new RegExp(words('toaster ovens?|fours? (?:à|a) micro-?ondes|fours? grille-pain').source, 'giu')
// Heat that is cooking, in English and French (owner answers 2026-12-20: the microwave is not
// cooking). Adjectives for food made already ("roasted peppers", "pain grillé") are not verbs here.
const COOKING = [
  words(
    'bake|baking|preheat\\p{L}*|oven|ovens|broil\\p{L}*|roasting|roast (?:in|for|at|until|the|it|them)|barbecue|bbq|air[- ]fry(?:er)?|deep[- ]fr\\p{L}*|pan[- ]fr\\p{L}*|fry|frying|stir[- ]fry|sauté|saute|sautéing|sauteing|sear|searing|simmer\\p{L}*|boil|boiling|bring to (?:a|the) boil|poach\\p{L}*|steam (?:the|it|them|for|until)|skillet|frying pan|saucepan|stovetop|stove|wok|braise\\p{L}*',
  ),
  words(
    'préchauff\\p{L}*|(?:au|du|le|un) four|four (?:à|a) (?:\\d|convection|gaz)|frire|friture|friteuse|poêle|poêles|poêlez|poêler|mijot\\p{L}*|rôtir|rôtissez|bouillir|bouillez|bouillante?s?|ébullition|faire sauter|sautez|saisir|saisissez|barbecue|bbq|braiser|braisez|pocher|pochez|casserole|cuisinière|plaque de cuisson',
  ),
]
// "Cook", "cuire", "grill": cooking unless the step names the microwave or the toaster.
const COOK = words('cook|cooking|cuire|cuisson|faites cuire|grill (?:the|it|them|for|until|over|on)|grilling|griller|grillez')
const MICROWAVE = words('microwave\\p{L}*|micro-?ondes?|toaster|grille-pain|toast')

/** True when a step needs heat other than the microwave or the toaster. */
export function usesHeat(step: string): boolean {
  const s = step.replace(ALLOWED_HEAT, ' microwave ')
  if (COOKING.some((re) => re.test(s))) return true
  // Reheating with no appliance named is taken as the microwave; cooking needs one named.
  return COOK.test(s) && !MICROWAVE.test(s)
}

// Meat, poultry, fish and seafood in English and French, and what is made from them (broth, fish
// sauce). "Veggie", "vegan" or "plant-based" in the same name is a stand-in ("vegan sausage").
const MEAT = words(
  'meat|meats|beef|steak|veal|pork|ham|bacon|pancetta|prosciutto|salami|pepperoni|chorizo|sausages?|hot dogs?|lamb|chicken|turkey|duck|goose|fish|salmon|tuna|cod|haddock|tilapia|trout|halibut|sole|pollock|sardines?|anchov\\p{L}*|shrimps?|prawns?|crab|lobster|scallops?|mussels?|clams?|oysters?|squid|calamari|seafood|gelatin|' +
    'viandes?|bœuf|boeuf|steak|veau|porc|jambon|lardons?|pancetta|saucisses?|saucissons?|chorizo|agneau|poulet|dinde|canard|oie|poissons?|saumon|thon|morue|aiglefin|truite|flétan|sardines?|anchois|crevettes?|crabe|homard|pétoncles?|moules?|palourdes?|huîtres?|calmars?|fruits de mer|cretons|smoked meat|gélatine',
)
const STAND_IN = words('veggie|vegan|vegetarian|plant[- ]based|végé|végétarien\\p{L}*|végétalien\\p{L}*|végane|vegane|sans viande|meatless|imitation')

/** True when an ingredient name is meat, poultry, fish or seafood (or made from them). */
export function isMeat(name: string): boolean {
  return MEAT.test(name) && !STAND_IN.test(name)
}

const STAPLES = new Set(['water', 'eau', 'salt', 'sel', 'pepper', 'poivre', 'oil', 'huile', 'cooking oil', 'huile vegetale', 'huile d olive', 'olive oil', 'sel et poivre', 'salt and pepper'])

/** "(à acheter)", "(to buy)" and the like that the AI sometimes adds to a substitute's name. */
const TO_BUY = /\s*\([^()]*(?:acheter|to buy)[^()]*\)\s*/giu

/** Food that is a risk past its date, even when the app only guessed the date. */
const RISKY = new Set(['meat', 'seafood', 'leftovers'])

/**
 * Past its expiry date (`today` as YYYY-MM-DD; the day itself is still good). A date the app
 * guessed counts only for food that is a risk, out of the freezer: an onion one day over its
 * estimate is not a missing onion. The app does the same (apps/web/src/lib/recipes.ts, pastDate).
 */
const expired = (i: RecipeInventoryItem, today: string | undefined) =>
  Boolean(today && i.expiresOn && i.expiresOn < today && (!i.estimated || (i.location !== 'freezer' && RISKY.has(i.category ?? ''))))

/** With `today`, food past its date is left out: an ingredient is never "have" because of it. */
export function toRecipe(r: RecipeOut, all: RecipeInventoryItem[], today?: string): Recipe {
  const inventory = all.filter((i) => !expired(i, today))
  const ids = new Set(inventory.map((i) => i.id))
  // An ingredient named exactly like an inventory item is that item, even when the AI forgot its
  // id (owner report 2026-12-19: "Riz" missing with 10 kg of Riz in the pantry).
  const byName = new Map<string, string>()
  // The key all leftovers share names no dish.
  for (const i of inventory) for (const n of [i.name, i.canonicalName === 'leftovers' ? null : i.canonicalName]) if (n && !byName.has(foodKey(n))) byName.set(foodKey(n), i.id)
  return {
    title: r.title,
    mealType: r.meal_type,
    minutes: r.total_minutes,
    difficulty: r.difficulty,
    servings: r.servings,
    ingredients: r.ingredients.map((g) => {
      const itemId = (g.item_id && ids.has(g.item_id) ? g.item_id : null) ?? byName.get(foodKey(g.name)) ?? null
      const staple = !itemId && (g.staple || STAPLES.has(foodKey(g.name)))
      const status: IngredientStatus = itemId ? 'have' : staple ? 'staple' : 'missing'
      const subName = g.substitute?.replace(TO_BUY, ' ').trim()
      const sub = status === 'missing' && subName && foodKey(subName) !== foodKey(g.name)
        ? { name: subName, itemId: (g.substitute_item_id && ids.has(g.substitute_item_id) ? g.substitute_item_id : null) ?? byName.get(foodKey(subName)) ?? null }
        : undefined
      return { name: g.name, quantity: g.quantity ?? null, status, itemId, ...(sub ? { substitute: sub } : {}) }
    }),
    steps: r.steps,
    source: null,
    ...(r.section ? { section: r.section } : {}),
    tags: {
      ...(r.cuisine ? { cuisine: r.cuisine } : {}),
      ...(r.main ? { main: r.main } : {}),
      ...(r.dish ? { dish: r.dish } : {}),
      methods: r.methods,
      // Meatless only when the AI says so and no ingredient is meat.
      meatless: r.meatless === true && !r.ingredients.some((g) => isMeat(g.name)),
    },
    ...(r.tip ? { tip: r.tip } : {}),
  }
}

/** True when the recipe passes the filters and is not hidden. */
export function keep(r: Recipe, f: RecipeFilters): boolean {
  if (f.hiddenKeys.has(titleKey(r.title))) return false
  if (f.favoriteKeys?.has(titleKey(r.title))) return false
  if (f.mealFixed && r.mealType !== f.mealType) return false
  if (f.maxMinutes !== undefined && r.minutes > f.maxMinutes) return false
  if (f.difficulties?.length && !f.difficulties.includes(r.difficulty)) return false
  if (f.noCook && r.steps.some(usesHeat)) return false
  if (f.cuisines?.length && !(r.tags?.cuisine && f.cuisines.includes(r.tags.cuisine))) return false
  if (f.mains?.length && !(r.tags?.main && f.mains.includes(r.tags.main))) return false
  if (f.dishes?.length && !(r.tags?.dish && f.dishes.includes(r.tags.dish))) return false
  if (f.methods?.length && !r.tags?.methods.some((m) => f.methods!.includes(m))) return false
  if (f.meatless && !(r.tags?.meatless && !r.ingredients.some((g) => isMeat(g.name)))) return false
  if (f.mustUse?.length) {
    const used = new Set(r.ingredients.map((g) => g.itemId))
    if (!f.mustUse.every((id) => used.has(id))) return false
  }
  return true
}

/** The checks, one recipe at a time (a streamed answer): the recipe to show, or null when it is
 *  dropped. Titles already let through are remembered. */
export function recipeFilter(inventory: RecipeInventoryItem[], f: RecipeFilters): (r: RecipeOut) => Recipe | null {
  const seen = new Set<string>()
  // A chosen ingredient that is expired shows as missing; it must not drop every recipe.
  const gone = new Set(inventory.filter((i) => expired(i, f.today)).map((i) => i.id))
  const filters = f.mustUse ? { ...f, mustUse: f.mustUse.filter((id) => !gone.has(id)) } : f
  return (r) => {
    const recipe = toRecipe(r, inventory, f.today)
    const key = titleKey(recipe.title)
    if (seen.has(key) || !keep(recipe, filters)) return null
    seen.add(key)
    return recipe
  }
}

export function normalizeRecipes(out: RecipeOut[], inventory: RecipeInventoryItem[], f: RecipeFilters): Recipe[] {
  const check = recipeFilter(inventory, f)
  return out.flatMap((r) => check(r) ?? [])
}

/** A kept answer is out of date when an item it uses is gone, or when 3 or more items were
 *  added or removed since (Spec 5, "Saved suggestions"). */
export function inventoryChanged(recipes: Recipe[], savedIds: string[], currentIds: string[]): boolean {
  const now = new Set(currentIds)
  for (const r of recipes) for (const g of r.ingredients) if (g.itemId && !now.has(g.itemId)) return true
  const before = new Set(savedIds)
  let diff = 0
  for (const id of now) if (!before.has(id)) diff++
  for (const id of before) if (!now.has(id)) diff++
  return diff >= 3
}
