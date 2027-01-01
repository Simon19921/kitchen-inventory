// Estimated expiry dates (M4). The table is generated from USDA FoodKeeper and Health Canada by
// data/foodkeeper/build_shelf_life.py; see docs/DECISIONS.md. No AI call: a food that is not in
// the table gets its category's default for the place.
import table from './shelfLife.data.json'
import type { Category, InventoryItem, ItemLocation, ItemPatch, NewItem } from '../services/types'
import { todayIso } from './inventory'
import { remember } from './remember'

// From here to "type FoodLike" is copied word for word for the thaw alert, into
// supabase/functions/_shared/push/app-copy.ts (a test there fails when the two differ).
type Days = number | 'never'
type Times = Partial<Record<ItemLocation, Days>>
/** Where it is found in a Québec grocery store (M7: the shopping list is grouped by aisle). */
export const AISLES = ['produce', 'dairy', 'meat', 'bakery', 'pantry', 'frozen', 'beverages', 'household', 'other'] as const
export type Aisle = (typeof AISLES)[number]
type Food = Times & { names: string[]; aisle: Aisle; src: string; opened?: Partial<Record<'fridge' | 'pantry', number>>; unopened?: number; whole?: boolean }

const NEVER = 'never'

/** "Pâté" as "patee", and so is a name ending in "pate" (English "liver pate"); "pâte" (dough) and
 *  "pâtes" or "pates" (pasta) stay. */
export const markPate = (s: string) => s.normalize('NFC').replace(/(p[âa]t)é/gi, '$1ee').replace(/\bpate\s*$/i, 'patee')

/** Lowercase, no accents or punctuation, and no plural "s", "x" or "es" ("tomatoes") on each word.
 *  "Pâté" keeps a mark of its é: without it, it would be the same word as "pâtes" (pasta). */
export const normalizeFoodName = remember((s: string): string =>
  markPate(s)
    .replace(/œ/gi, 'oe')
    .replace(/æ/gi, 'ae')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((w) => (/[^aeiou]oes$/.test(w) && w.length > 6 ? w.slice(0, -2) : w.length > 3 && /[sx]$/.test(w) && !/ss$/.test(w) ? w.slice(0, -1) : w))
    .join(' '),
)

let index: Map<string, Food> | null = null
function foods(): Map<string, Food> {
  if (!index) {
    index = new Map()
    for (const f of table.foods as Food[]) for (const n of f.names) index.set(normalizeFoodName(n), f)
  }
  return index
}

/**
 * The table entry for a name: the whole name first, then the longest known name inside it
 * ("frozen ground beef" → ground beef). On a tie the last one wins, the main word in English
 * ("milk chocolate" → chocolate).
 */
export const findFood = (name: string | null | undefined): Food | null => (name ? lookUp(name) : null)

/** For comparing: food that keeps, or that has no time in the fridge, is the longest. */
const fridgeDays = (f: Food) => (typeof f.fridge === 'number' ? f.fridge : Infinity)

/** Dishes that decide for the whole name: "ham and cheese sandwich" doesn't keep like cheese. */
const DISH = /^(?:sandwiche?|panini|burger|hamburger|cheeseburger|omelette|omelet|frittata|blt)$/
const DISH_PAIR = /\b(sou) (marin)\b|\b(grilled) (cheese)\b|\b(croque) (monsieur|madame)\b/
/** The same, but only with what is in them: alone, "nachos" are chips and "wraps" are tortillas. */
const DISH_WITH = /^(?:taco|burrito|quesadilla|enchilada|fajita|poutine)$/
/** Only with cheese, meat or the like: "wraps aux épinards" are tortillas, "soufflés de riz" a snack. */
const DISH_FRESH = /^(?:nacho|souffle|wrap)$/
const LINK = /^(?:a|au|aux|de|du|des|d|l|la|le|et|sur|pour|with|and|for|on|avec)$/
/** A product named after a dish says so first in French ("fromage burger", "croustilles saveur cheeseburger")… */
const PRODUCT_FIRST = /^(?:pain|fromage|croustille|chip|craquelin|cracker|biscuit|pickle|cornichon|laitue|oignon|tomate|vinaigrette|sauce|trempette|tartinade|epice|assaisonnement|relish|moutarde|mayonnaise|mayo|ketchup|tortilla|galette|boulette|viande|garniture|laniere|kit|trousse|ensemble|melange|pizza|saveur|salade|soupe|coquille|sac|papier|riz|mai|ble|popcorn|nouille|pate|baton|bun|muffin|marinade|salsa|barre|tranche|rape|gaufrette|triscuit|goldfish|granola|chocolat|piment|olive|doritos|pringles|ritz|bonbon|gummy|jujube)$/
/** …and last in English ("burger relish")… */
const PRODUCT_LAST = /^(?:relish|sauce|gravy|dressing|marinade|salsa|tortilla|dip|roll|thin|bowl|biscuit|wafer|bar|dill|saver|stacker|topping|filling|strip)$/
/** …where these are a product alone ("sandwich cheese"), but a filling among others ("sandwich egg cheese"). */
const PRODUCT_ALONE = /^(?:cheese|slice|pickle|lettuce|meat|rice)$/
/** A product even with meat in its name: "chicken sandwich spread". */
const PRODUCT_ALWAYS = /^(?:bread|bun|chip|cracker|cookie|mix|kit|shell|seasoning|spice|spread|bag|noodle|pizza|soup|salad|helper)$/

const MAC = /\bmac(?:aroni)? (?:(?:and|n|au|et) )?(?:cheese|fromage)\b/
const BOX_BRAND = /\b(?:kraft|kd|annie|velveeta|box|boite)\b/
const HOMEMADE = /\b(?:maison|homemade|home made|baked|gratine|cuit|cooked|fresh|frai)\b/

/** Every food named in these words. */
const knownIn = (words: string[]): Food[] =>
  words.flatMap((_, i) => words.slice(i).flatMap((__, n) => {
    const food = foods().get(words.slice(i, i + n + 1).join(' '))
    return food && !food.whole ? [food] : []
  }))

/**
 * Whether a name is a dish (a sandwich, an omelette, a burrito with something in it) and not a
 * product made for one or tasting like one. When in doubt it isn't: the name keeps its usual time.
 */
function dishIn(key: string): { inside: Food[] } | null {
  if (/\b(?:ice cream|creme glacee|glacee?|gelato|klondike|fudgsicle|saveur|flavou?red|flavou?r)\b/.test(key)) return null
  // The plain box is found by its whole name; cooked, or with something in it, it is a dish.
  const box = MAC.exec(key)
  if (box) {
    const added = knownIn(key.replace(box[0], ' ').trim().split(/ +/)).filter((f) => !/^(?:pasta|cheese)$/.test(f.names[0]))
    // A shop's ready meal is as likely as a box: only a known brand is one.
    return added.length || !BOX_BRAND.test(key) || HOMEMADE.test(key) ? { inside: added } : null
  }
  const words = key.replace(DISH_PAIR, 'sandwich').split(' ')
  const at = words.findIndex((w) => DISH.test(w) || DISH_WITH.test(w) || DISH_FRESH.test(w))
  if (at < 0) return null
  const word = words[at]
  const [before, after] = [words.slice(0, at), words.slice(at + 1)]
  const link = after.findIndex((w) => LINK.test(w))
  const rest = [...before, ...after]
  const inside = knownIn(rest)
  const meat = inside.some((f) => f.aisle === 'meat')
  const fresh = meat || inside.some((f) => f.aisle === 'dairy' || f.names[0] === 'hummus' || f.names[0] === 'tofu')
  // "Pain à sandwich", "poulet pour fajitas": made for the dish. Not "pain sandwich garni au poulet".
  if ((/^(?:a|pour|for)$/.test(before.at(-1) ?? '') || before.some((w) => PRODUCT_FIRST.test(w))) && !(meat && before.includes('pain'))) return null
  const next = link < 0 ? after : after.slice(0, link)
  if (next.some((w) => PRODUCT_ALWAYS.test(w) || (!meat && PRODUCT_LAST.test(w)))) return null
  if (!meat && next.length && !/^(?:omelet|frittata)/.test(word) && next.every((w) => PRODUCT_ALONE.test(w))) return null
  if (DISH_WITH.test(word) && !inside.length) return null
  if (DISH_FRESH.test(word) && (!fresh || (word === 'nacho' && link !== 0 && !(meat && link > 0)))) return null
  return { inside }
}

/** As a dish: the table's time for one, unless what is in it keeps less. */
function asDish(dish: { inside: Food[] }, usual: Food | null): Food {
  const plain = foods().get('sandwich')!
  const least = [...dish.inside.filter((f) => f.aisle === 'meat'), ...(usual && usual.pantry === undefined ? [usual] : [])]
    .reduce((a, f) => (fridgeDays(f) < fridgeDays(a) ? f : a), plain)
  // Canned tuna has no time of its own in the fridge.
  return least === plain && dish.inside.some((f) => f.aisle === 'meat' && f.fridge === undefined) ? foods().get('fish sandwich')! : least
}

/** What stands before "with", "aux"…: the food itself. */
const mainPart = (key: string) => key.split(/ (?:with|avec|aux?|a|in|et|and) /)[0]
const DRY = /\b(?:dry|dried|sec|sechee?)\b/

/** A mix or a dry version of food that is sold fresh: "waffle mix", "tortellinis secs". */
export function isDry(name: string): boolean {
  const key = normalizeFoodName(name)
  if (/\b(?:fresh|frai|fraiche)\b/.test(key)) return false
  return DRY.test(mainPart(key)) || /\b(?:mix|melange|preparation|assaisonnement|seasoning|cone|cornet|graham|powder|poudre)\b/.test(mainPart(key))
}

const isPasta = (f: Food) => /^(?:pasta|egg noodles|mac and cheese)$/.test(f.names[0])
/** Pasta already cooked or dressed: a meal, not the box. */
const PASTA_DISH = /\b(?:salad|salade|alfredo|bolognai?se?|bolognese|primavera|carbonara|pesto|marinara|rose|sauce|viande|meat|meatball|boulette|cheese|fromage|cuit|cuite|cooked|gratin|gratine|homemade|maison|leftover|reste)\b/
const pastaDish = (key: string, usual = ingredientIn(key)) => usual !== null && isPasta(usual) && PASTA_DISH.test(key) && !foods().has(key)
/** Fresh pasta, not pasta with fresh tomatoes nor dry pasta with fresh eggs. */
const freshPasta = (key: string) =>
  !DRY.test(key) && /\b(?:fresh|frai|fraiche|farcie|olivieri)\b/.test(mainPart(key.replace(/ aux oeuf\b/, '')))

/** The bottle, not the bacon: "bacon ranch dressing". Read as typed ("bacon, ranch dressing" is both),
 *  and only alone or after a brand: "wings bacon ranch dressing" is a meal. */
const BACON_DRESSING =
  /^\s*(?:(?:kraft|hidden valley|ken['’]?s|wish-?bone|newman['’]?s own|ren[ée]e['’]?s|compliments|great value|light|creamy) )*(?:bacon[ -]ranch(?: salad)? dressing|vinaigrette ranch (?:au )?bacon)(?: \d+ ?(?:ml|l|g|oz))?\s*$/i

/** Raw meat sold ground. Not fish: no official time for it ground, it keeps the fish's. */
const MEAT =
  '(?:meat|viande|chicken|poulet|turkey|dinde|dindon|poultry|volaille|duck|canard|pork|porc|veal|veau|beef|boeuf|steak|angu|wagyu|lamb|agneau|bison|venison|deer|cerf|chevreuil|moose|orignal|elk|wapiti|gibier|caribou|venaison|sanglier|cheval|mouton|mutton|goose|oie|rabbit|lapin)'
const HAS_MEAT = new RegExp(`\\b${MEAT}\\b`)
/** A burger with meat named may be raw ground meat: "turkey bacon burger", "burger maison à l'agneau". */
const BURGER = /\b(?:ham|cheese)?burger\b/
const TURKEY_OR_LAMB = /\b(?:turkey|dinde|dindon|lamb|agneau)\b/
/** The same meat in another shape: "pork patties", "boulettes de veau", "chicken balls". */
const SHAPE = new RegExp(`\\b(?:patt(?:y|ie?)|slider|galette|boulette|meatball|${MEAT} ball)\\b`)
/** Meatballs, even when the meat isn't named. "Boulettes au fromage" too, but not "boulettes de riz". */
const MEATBALL = /\b(?:meatball|meat ball)\b|^(?:\w+ )?boulette\b(?! (?:de|d) )/
/** "Dindon haché extra maigre", "haché de porc", "ground white turkey", "pork mince": in any order. */
const HOW = '(?:(?:extra|mi|lean|maigre|medium|regular|white|dark|fresh|frai|fraiche|frozen|organic|biologique|bio|halal|kosher|casher|blanc|local|exceldor|du quebec|grass fed|\\d+) )*'
const GROUND = new RegExp(
  `\\b(?:ground|minced) ${HOW}${MEAT}\\b|\\b${MEAT} ${HOW}hachee?\\b|\\bhache ${HOW}(?:de |d )${MEAT}\\b|\\b${MEAT} (?:mince|(?:ground|minced)(?= (?:\\d|lean|extra)|$))`,
)
/** Made of plants, whatever meat it is named after. Not "beef and vegan cheese burger" nor "chicken veggie patties". */
const PLANT = new RegExp(
  `(?<!fromage )\\b(?:(?<!${MEAT} )veggie|vege|vegan|vegetarian|vegetarien|vegetarienne|vegetalien|vegetalienne|vegetal|vegetale|plant based|plant protein|a base de plante|meatless|meat free|san viande|mock|simili|beyond|impossible|gardein|yve)\\b(?! (?:cheese|mayo))`,
)
/** What the animal ate, or what comes with it: "vegetarian fed turkey", "chapelure végétale", "with vegan mayo". */
const NOT_THE_FOOD = /\b(?:vegetarian|vegetable|veggie) (?:grain )?fed\b|\b(?:alimentation|nourri|nourrie|grain|gras|chapelure|huile|diete)\b(?: \w+){0,3}? (?:vegetal|vegetale|vegetarien|vegetarienne)\b| (?:with|avec|and|et) .*/g
/** Meatballs of plants or sweets, when no meat is named: "tofu meatballs", "boulettes aux lentilles". */
const OTHER_BALL =
  /\b(?:tofu|tempeh|seitan|soy|soya|lentil|bean|chickpea|falafel|eggplant|mushroom|quinoa|cauliflower|zucchini) meat ?ball\b|\bboulette (?:aux?|a la|a l) (?:tofu|tempeh|seitan|soya|lentille|poi|legume|aubergine|champignon|quinoa|haricot|courgette|noi|coco|datte|chocolat|avoine|ri|riz|pomme|patate|beurre)\b/
const isPlant = (key: string) => PLANT.test(key.replace(NOT_THE_FOOD, ' '))
/** A meal or a product with these words is not the meat: "meatball soup", "riz aux boulettes", "sauce à boulettes". */
const MEAL_OR_PRODUCT =
  '(?:soup|soupe|stew|ragout|chili|curry|casserole|lasagna|lasagne|pizza|rice|riz|couscou|quinoa|noodle|nouille|pasta|pate|spaghetti|spaghettini|linguine|penne|macaroni|fettuccine|ziti|sub|sandwich|salad|salade|taco|poutine|bowl|bol|tajine|pie|pain|bread|bun|roll|sauce|gravy|seasoning|assaisonnement|epice|spice|mix|melange|kit|marinade|glaze|broth|bouillon|chapelure|breadcrumb)'
const LINKS = '(?:a|au|aux|de|du|des|d|l|la|et|avec|pour|with|and|for|in|of)'
const SHAPES = '(?:patt(?:y|ie?)|slider|galette|boulette|meatball|ball)'
const MEAL_AROUND = new RegExp(`\\b${MEAL_OR_PRODUCT}\\b.* ${LINKS} (?:.* )?${SHAPES}\\b|\\b(?:patt(?:y|ie?)|slider|meatball|ball) (?:(?!${LINKS} )\\w+ )*${MEAL_OR_PRODUCT}\\b`)
/** Already cooked: the usual time. "Galette de sarrasin au poulet" is a crêpe, "pains burger" are buns. */
const SAYS_COOKED = /\b(?:cooked|cuite?|precooked|precuite?|pulled|effiloche)\b|\bgalette (?:de )?(?:sarrasin|ri|riz|mai|ble)\b|^pain /
/** "Pas encore cuites", "partially cooked", "crues ou cuites": may be raw. */
const HALF_COOKED = /\b(?:non|pas|not|jamai|never|partiellement|partially|moitie|half|semi|crue?|raw)\b/
const isCooked = (key: string) => SAYS_COOKED.test(key) && !HALF_COOKED.test(key)
/** Turkey and lamb whatever else the name says, as decided on 2026-12-23. */
const isGroundBurger = (key: string) => BURGER.test(key) && (TURKEY_OR_LAMB.test(key) || (HAS_MEAT.test(key) && !isPlant(key) && !isCooked(key)))
const FISH = /^(?:HC:fish|HC:shellfish|FK61[89]$)/

/** Whether a name is raw ground meat, or may be: Health Canada counts burgers and meatballs with it
 *  (docs/DECISIONS.md, "Every burger, patty and meatball of meat"). */
function isGround(key: string, usual: Food | null): boolean {
  // "Sausage patties", "shrimp and pork balls": the usual time is as short.
  if (isPlant(key) || (usual && fridgeDays(usual) <= 1 && typeof usual.freezer === 'number' && usual.freezer <= 60)) return false
  // "Haché de poulet cuit" is cooked chicken.
  if (usual?.src.startsWith('HC:leftover') && isCooked(key)) return false
  // "Chili au dindon haché" is the chili.
  if (GROUND.test(key)) return usual?.aisle !== 'other'
  if (isCooked(key) || MEAL_AROUND.test(key)) return false
  return (SHAPE.test(key) && HAS_MEAT.test(key)) || (MEATBALL.test(key) && !OTHER_BALL.test(key) && !(usual && FISH.test(usual.src)))
}

const lookUp: (name: string) => Food | null = remember((name: string): Food | null => {
  const key = normalizeFoodName(name)
  const exact = foods().get(key)
  if (exact || !key) return exact ?? null
  const words = key.split(' ')
  // "Assaisonnement à tacos", "chicken seasoning"; not "chicken, Italian seasoning" or "wings with cajun seasoning".
  if (!/,/.test(name) && !words.some((w) => /^(?:with|avec|and|et)$/.test(w)) && (words[0] === 'assaisonnement' || (words.at(-1) === 'seasoning' && (words.length === 2 || !knownIn(words).some((f) => f.aisle === 'meat')))))
    return foods().get('spice') ?? null
  if (BACON_DRESSING.test(name)) return foods().get('creamy dressing')!
  // "Lean ground hamburger", "hamburger haché maigre": the raw meat.
  if (/\b(?:ham)?burger\b/.test(key) && /\b(?:ground|hache|lean|maigre)\b/.test(key)) return foods().get('ground beef')!
  const usual = ingredientIn(key)
  const dish = dishIn(key)
  if (dish) return asDish(dish, isGroundBurger(key) ? foods().get('ground beef')! : usual)
  if (MAC.test(key) && !knownIn(words).some((f) => f.aisle === 'meat')) return foods().get('mac and cheese')!
  if (pastaDish(key, usual)) return asDish({ inside: knownIn(words) }, null)
  if (isGround(key, usual)) return foods().get('ground beef')!
  // "Spaghettis frais", "fresh egg noodles".
  if (usual && (isPasta(usual) || usual.names[0] === 'ravioli') && freshPasta(key)) return foods().get('fresh pasta')!
  return usual
})

const FRENCH_MEAT = /^(?:poulet|dinde|dindon|porc|boeuf|bifteck|veau|agneau|jambon|canard|saumon|truite|poisson|morue|tilapia|crevette|petoncle|saucisse|steak|bacon)$/
/** The known food inside a longer name. */
function ingredientIn(key: string): Food | null {
  const all = foods()
  const exact = all.get(key)
  if (exact && !exact.whole) return exact
  const words = key.split(' ')
  let best: { food: Food; len: number; start: number; end: number } | null = null
  /** The food named first, the longest name that starts there. */
  let first: { food: Food; start: number } | null = null
  for (let start = 0; start < words.length; start++) {
    for (let end = start + 1; end <= words.length; end++) {
      const food = all.get(words.slice(start, end).join(' '))
      const len = end - start
      if (food && !food.whole && (!first || start === first.start)) first = { food, start }
      if (food && !food.whole && (!best || len > best.len || (len === best.len && end >= best.end))) best = { food, len, start, end }
    }
  }
  if (!best) return null
  // French names the food first: "farine de maïs" is flour, "confiture de fraises" is jam. Not when
  // what follows is meat or fish, which keeps the least: "riz au poulet" stays chicken.
  let { food, start } = best
  // What comes with the food never gives it more time. Dried fruit and rice cakes are often a side:
  // "turkey, dried cranberries", "dried apricot chicken" and "rice cakes with shrimp" keep like the
  // rest of the name. So does what stands before "with" ("chicken with apples").
  const matched = words.slice(start, best.end).join(' ')
  // "Steak, onion rings", "meatloaf with onion rings": the meat or the dish, whatever it keeps.
  if (/^(?:onion rings|frozen yogurt)$/.test(food.names[0]) || /\b(?:onion ring|rondelle d oignon)\b/.test(matched)) {
    const rest = ingredientIn([...words.slice(0, start), ...words.slice(best.end)].join(' '))
    if (rest && (/^(?:meat|other)$/.test(rest.aisle) || /^(?:egg|tofu)$/.test(rest.names[0]))) return rest
  }
  const isSide = food.names[0] === 'dried fruit' || /\b(?:rice cake|galette de ri)/.test(matched)
  const main = isSide
    ? ingredientIn([...words.slice(0, start), ...words.slice(best.end)].join(' '))
    : / (?:with|avec) /.test(key) ? ingredientIn(key.slice(0, key.search(/ (?:with|avec) /))) : null
  // Without a time of its own in the fridge (canned tuna), it takes its category's.
  if (main && ((main.fridge == null && main.names[0] !== 'frozen yogurt') || fridgeDays(main) < fridgeDays(food))) return main
  // Raw meat or fish named first in French, then what it comes with: "poulet pinottes", "porc, sauce au yogourt".
  if (first && food.aisle !== 'meat' && first.food.aisle === 'meat' && FRENCH_MEAT.test(words[first.start]) && !/ en (?:conserve|boite|canne)\b| (?:spice|seasoning|rub)\b/.test(key) && first.food.fridge != null && fridgeDays(first.food) < fridgeDays(food)) return first.food
  while (food.aisle !== 'meat') {
    const link = /(?:^| )(?:de la|de l|a la|a l|de|du|des|d|au|aux)$/.exec(words.slice(0, start).join(' '))
    const before = link ? words.slice(0, start).join(' ').slice(0, link.index).split(' ').filter(Boolean) : []
    // "Pâte de/à" is dough or paste, not pasta; "pâtes au fromage" is.
    const dough = before.at(-1) === 'pate' && !/ aux?$/.test(link?.[0] ?? '')
    const from = dough ? -1 : before.findIndex((_, i) => ((f) => f && !f.whole)(all.get(before.slice(i).join(' '))))
    if (from < 0) break
    food = all.get(before.slice(from).join(' '))!
    start = from
  }
  // Bread made with butter, whatever stands between: "pains briochés burger au beurre". Not "naan, poulet au beurre".
  if (food.names[0] === 'butter' && first?.food.aisle === 'bakery' && fridgeDays(first.food) < fridgeDays(food)) return first.food
  // Meat or fish in bread or with cheese keeps the least, wherever it stands: "croissant jambon fromage",
  // "pork buns", "lobster roll". Not a dry or canned product ("chips saveur bacon").
  // "Chicken burger buns" are the bread for a burger.
  if (/^(?:bakery|dairy)$/.test(food.aisle) && !/^egg/.test(food.names[0]) && !SHELF_STABLE.test(key) && !BREAD_FOR.test(key)) {
    const meat = knownIn(words).filter((f) => f.aisle === 'meat' && f.fridge != null).sort((a, b) => fridgeDays(a) - fridgeDays(b))[0]
    if (meat && fridgeDays(meat) < fridgeDays(food)) return meat
  }
  return food
}

const BREAD_FOR = /\b(?:burger|hamburger|slider|hot ?dog|sous marin|sub)\b/
const SHELF_STABLE = /\b(?:en conserve|canned|conserve|boite|seche|dried|deshydrate|jerky|flavou?r|flavou?red|saveur|aromatise|chip|cracker|biscuit|poudre|powder|spread|tartinade)\b/

type FoodLike = { name: string; canonicalName?: string | null; category: Category }

/** The table's food for an item. The matching key comes first, but a short one ("sandwich", "linguine")
 *  doesn't hide the meat or fish in the name. */
function knownFood(food: FoodLike): Food | null {
  // The leftovers' key says nothing about the food once it is filed elsewhere: "Bœuf haché" moved to Meat.
  const canonical = food.canonicalName === LEFTOVERS && food.category !== 'leftovers' ? null : food.canonicalName
  const [key, name] = [findFood(canonical), findFood(food.name)]
  // The key "meatball" says little: "Boulettes végétariennes", "Boulettes de poisson" and "Soupe aux boulettes" are read by their name.
  if (key && /^(?:meat ?ball|boulette)$/.test(normalizeFoodName(food.canonicalName ?? ''))) {
    const typed = normalizeFoodName(food.name)
    if (isPlant(typed) || OTHER_BALL.test(typed) || isCooked(typed) || MEAL_AROUND.test(typed) || (name && FISH.test(name.src))) return name
  }
  const hidden = name && (name.aisle === 'meat' || name.names[0] === 'fresh pasta')
  if (key && hidden && (isPasta(key) || /sandwich$|^spice$/.test(key.names[0])) && fridgeDays(name) < fridgeDays(key)) return name
  // "Burgers de dinde" with the key "turkey": ground meat, whatever the key.
  if (key?.aisle === 'meat' && name && /^ground /.test(name.names[0]) && fridgeDays(name) < fridgeDays(key)) return name
  return key ?? name
}

/** The matching key leftovers share (lib/leftovers.ts): it says nothing about which food. */
const LEFTOVERS = 'leftovers'

/** Table entries that are a prepared food, not an ingredient: found anywhere in a name. */
const PREPARED = new Set([
  'HC:leftover_meat', 'HC:leftover_poultry_fish',
  'FK177', 'FK178', 'FK180', 'FK190', 'FK191', 'FK211', 'FK418', 'FK420', 'FK572', 'FK603',
])

/**
 * The one leftovers rule (Leftovers category). Leftovers and cooked dishes keep a week in the
 * fridge (owner decision 2026-12-20), but a food typed as itself ("egg salad", "quiche", "rice")
 * keeps its own table time when that is shorter. A homemade soup is a cooked meal like the others: the
 * week. So is a name that says leftovers ("Leftovers: rice"). An ingredient inside a
 * dish's name doesn't count: "Pulled pork" is not raw pork.
 */
function leftoverDays(food: FoodLike, location: ItemLocation): number {
  const entry = findFood(LEFTOVERS)?.[location]
  const cap = typeof entry === 'number' ? entry : (table.categories as Record<Category, Record<ItemLocation, number>>).leftovers[location]
  if (/\b(leftover|left over|reste|restant)\b/.test(normalizeFoodName(food.name))) return cap
  // "Tuna sandwich" is a cooked dish too, not the tuna.
  const key = normalizeFoodName(food.name)
  const named = dishIn(key) ? foods().get('sandwich')! : pastaDish(key) ? null : findFood(food.name)
  // "Partially cooked chicken patties", "boulettes crues": raw, not a leftover.
  if (named?.names[0].startsWith('ground ') && HALF_COOKED.test(key)) return typeof named[location] === 'number' ? named[location] : cap
  // "Spaghetti" among the leftovers is a meal, not the dry pasta.
  const exact = named !== null && !isPasta(named) && foods().get(key) === named
  const simple = food.canonicalName === LEFTOVERS ? null : findFood(food.canonicalName)
  const own = named && named.src !== 'HC:soup' && (exact || PREPARED.has(named.src)) ? named : simple && PREPARED.has(simple.src) ? simple : null
  // Every prepared food in the name counts, not only the one that names the dish: "chicken meatballs with coleslaw".
  const beside = exact || pastaDish(key) || named?.src === 'HC:soup' ? [] : knownIn(key.split(' ')).filter((f) => PREPARED.has(f.src))
  return Math.min(cap, ...[own, ...beside].map((f) => f?.[location]).filter((days) => typeof days === 'number'))
}

/** Days the food keeps in that place, 'never', from the table or the category default. */
export function shelfLifeDays(food: FoodLike, location: ItemLocation): Days {
  if (food.category === 'leftovers') return leftoverDays(food, location)
  const found = knownFood(food)
  const days = found?.[location]
  const usual = (table.categories as Record<Category, Record<ItemLocation, number>>)[food.category][location]
  // A cheesecake mix in the pantry isn't the cheesecake.
  if (location === 'pantry' && days === 1 && isDry(food.name)) return usual
  // "Burgers" filed under meat may be raw.
  if (found?.names[0] === 'sandwich' && typeof days === 'number') return Math.min(days, usual)
  return days ?? usual
}

/** Days the food keeps once opened in that place, when the table has a time for it.
 *  Freezing stops the clock, and leftovers have no package. */
export function openedDays(food: FoodLike, location: ItemLocation): number | null {
  if (food.category === 'leftovers' || location === 'freezer') return null
  const days = knownFood(food)?.opened?.[location]
  // A can or carton opened in the pantry goes to the fridge: there too, its time once opened counts from that day.
  if (days === undefined) return fridgeOnceOpened(food)
  const usual = shelfLifeDays(food, location)
  return usual === NEVER || days <= usual ? days : null
}

/** Food whose usual time in the fridge is already the time once opened (hummus, deli meat, plant
 *  drinks): the days the closed package keeps there. */
function unopenedDays(food: FoodLike, location: ItemLocation): number | null {
  if (food.category === 'leftovers' || location !== 'fridge') return null
  return knownFood(food)?.unopened ?? null
}

/**
 * For food that keeps for months in the pantry but only days in the fridge (cans, cartons of broth
 * or plant drinks, sauces), the time in the fridge once opened: that is where it has to go. Null
 * for the others (rice, oil, coffee...), and when the table doesn't say.
 */
export function fridgeOnceOpened(food: FoodLike): number | null {
  const known = knownFood(food)
  if (known?.opened?.pantry !== undefined) return null
  const pantry = shelfLifeDays(food, 'pantry')
  const fridge = known?.opened?.fridge ?? known?.fridge ?? (food.category === 'canned' ? shelfLifeDays(food, 'fridge') : undefined)
  return typeof pantry === 'number' && pantry >= 90 && typeof fridge === 'number' && fridge <= 30 ? fridge : null
}

function addDays(fromIso: string, days: number): string {
  const [y, m, d] = fromIso.split('-').map(Number)
  const date = new Date(y, m - 1, d + days)
  return todayIso(date)
}

/** The estimated expiry date (YYYY-MM-DD) counted from `fromIso`, or null for food that keeps. */
export function estimateExpiry(food: FoodLike, location: ItemLocation, fromIso: string): string | null {
  const days = shelfLifeDays(food, location)
  return days === NEVER ? null : addDays(fromIso, days)
}

/** The date an opened food keeps until, or null when no time once opened is known. */
export function openedUntil(food: FoodLike, location: ItemLocation, openedOn: string): string | null {
  const days = openedDays(food, location)
  return days === null ? null : addDays(openedOn, days)
}

const later = (a: string | null, b: string | null) => (a === null || b === null ? null : a > b ? a : b)

/**
 * The earlier of the estimate and the date the opened food keeps until. An estimate that already
 * counted the food as open from the first day (hummus: a week) gives way to the time the closed
 * package keeps, counted from `fromIso`: opened ten days later, it is good for a week from then.
 */
function withOpened(estimate: string | null, food: FoodLike, location: ItemLocation, openedOn: string | null, fromIso: string): string | null {
  const until = openedOn ? openedUntil(food, location, openedOn) : null
  if (!until) return estimate
  const closed = unopenedDays(food, location)
  const limit = closed === null ? estimate : later(estimate, addDays(fromIso, closed))
  return !limit || until < limit ? until : limit
}

/** The day an estimate was counted from: the day added, or later when the food was replaced by new
 *  or came out of the freezer since. */
function countedFrom(item: InventoryItem, today: Date): string {
  const added = todayIso(new Date(item.addedAt))
  const days = shelfLifeDays(item, item.location)
  // Once opened, the date may come from that day instead (never in the freezer).
  if ((item.openedOn && item.location !== 'freezer') || !item.expiresOn || days === NEVER) return added
  const from = addDays(item.expiresOn, -days)
  return from > added && from <= todayIso(today) ? from : added
}

/**
 * The day a package taken out of an item counts from: the item's own. When its date was typed (from
 * the package), early enough that an estimate never goes past that date.
 */
export function packageDay(item: InventoryItem, today: Date): string {
  const from = countedFrom(item, today)
  const days = shelfLifeDays(item, item.location)
  if (item.expiryEstimated || !item.expiresOn || days === NEVER) return from
  const latest = addDays(item.expiresOn, -days)
  return latest < from ? latest : from
}

/** `daysLeft`: only when it changes (see InventoryItem). */
type Expiry = { expiresOn: string | null; expiryEstimated: boolean; daysLeft?: number | null }

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)

/** Within what the database takes: a year typed wrong ("0202") never stops a save. */
const kept = (daysLeft: number) => Math.min(Math.max(daysLeft, -9999), 9999)

/** From today, the days left, but never more than the food keeps in its place (once opened, when known). */
function withDaysLeft(left: number, food: FoodLike, location: ItemLocation, today: string): string {
  const most = openedDays(food, location) ?? shelfLifeDays(food, location)
  return addDays(today, most === NEVER ? left : Math.min(left, most))
}

/** The expiry fields to save with a new item: the date given, or an estimate when none was given. */
export function expiryForNew(item: NewItem, today: Date = new Date()): Expiry {
  // Both given: the date of the package it was taken from (see planText), as sure as it was.
  if (item.expiresOn !== undefined) return { expiresOn: item.expiresOn, expiryEstimated: item.expiryEstimated ?? false }
  const estimate = estimateExpiry(item, item.location, todayIso(today))
  const expiry = { expiresOn: withOpened(estimate, item, item.location, item.openedOn ?? null, todayIso(today)), expiryEstimated: true }
  // Put in the freezer already opened: the days it would have in the fridge.
  const keeps = item.location === 'freezer' && item.openedOn ? (openedDays(item, 'fridge') ?? shelfLifeDays(item, 'fridge')) : NEVER
  return keeps === NEVER ? expiry : { ...expiry, daysLeft: kept(daysBetween(todayIso(today), addDays(item.openedOn!, keeps))) }
}

/**
 * The expiry fields to add to a change, or nothing. A date the user gives always wins (and stops
 * estimates for that item). An estimated date follows the item: moved to another place, it is
 * counted again from today (freezing pauses the clock, thawing restarts it); renamed or
 * recategorized, it is counted again from the day the estimate was counted from. Once opened, the
 * estimate is never later than the time the food keeps opened. Frozen once opened, the days it had
 * left are kept, and it has only those once thawed (owner decision 2026-12-23).
 */
export function expiryForChange(current: InventoryItem, patch: ItemPatch, today: Date = new Date()): Partial<Expiry> {
  // Both given: put back as they were (Undo).
  const noDaysLeft = (current.daysLeft ?? null) === null ? {} : { daysLeft: null }
  if (patch.expiresOn !== undefined && patch.expiryEstimated !== undefined)
    return { expiresOn: patch.expiresOn, expiryEstimated: patch.expiryEstimated, ...(patch.openedOn === undefined || patch.daysLeft !== undefined ? {} : noDaysLeft) }
  if (patch.expiresOn !== undefined) return { expiresOn: patch.expiresOn, expiryEstimated: false, ...noDaysLeft }
  if (!current.expiryEstimated) return {}
  const next = { ...current, ...patch }
  const moved = next.location !== current.location
  const renamed =
    next.name !== current.name || (next.canonicalName ?? null) !== current.canonicalName || next.category !== current.category
  const wasOpened = current.openedOn ?? null
  const openedOn = next.openedOn ?? null
  if (!moved && !renamed && openedOn === wasOpened) return {}
  const now = todayIso(today)
  // Past its date in the fridge or the pantry: a move never makes it good again (owner, 2026-12-31). Opened food
  // that goes in the freezer keeps its days left below instead, and a freezer date only says how long it stays good to eat.
  if (moved && current.location !== 'freezer' && !(openedOn && next.location === 'freezer') && current.expiresOn && current.expiresOn < now)
    return { expiresOn: current.expiresOn, expiryEstimated: true, ...noDaysLeft }
  const left = wasOpened ? (current.daysLeft ?? null) : null
  if (openedOn && left !== null) {
    // Opened, and frozen at some point since. A corrected day moves the days left as much.
    const more = daysBetween(wasOpened!, openedOn)
    if (current.location === 'freezer' && !moved && !renamed) return { daysLeft: kept(left + more) }
    if (current.location === 'freezer' && moved) return { expiresOn: withDaysLeft(left + more, next, next.location, now), expiryEstimated: true }
    if (current.location !== 'freezer' && next.location !== 'freezer' && current.expiresOn)
      return {
        expiresOn: withDaysLeft(daysBetween(now, current.expiresOn) + more, next, next.location, now),
        expiryEstimated: true,
        ...(more ? { daysLeft: kept(left + more) } : {}),
      }
  }
  if (openedOn && moved && next.location === 'freezer') {
    const before = openedOn === wasOpened ? current.expiresOn : (expiryForChange(current, { openedOn }, today).expiresOn ?? current.expiresOn)
    return { expiresOn: estimateExpiry(next, 'freezer', now), expiryEstimated: true, daysLeft: before ? kept(daysBetween(now, before)) : null }
  }
  let from = countedFrom(current, today)
  // No longer opened: counted from the day it was thawed.
  if (left !== null && current.location !== 'freezer' && current.expiresOn) from = later(from, addDays(current.expiresOn, -left))!
  let estimate: string | null
  // The day the time once opened counts from: time in the freezer doesn't count.
  let openedFrom = openedOn
  if (moved) {
    from = todayIso(today)
    estimate = estimateExpiry(next, next.location, from)
    if (openedOn && current.location === 'freezer') openedFrom = todayIso(today)
  } else if (renamed) {
    estimate = estimateExpiry(next, next.location, from)
    // A date worked out with an older, longer time puts that day too late: a new name alone never
    // gives more than its time since the day it was added.
    const most = later(current.expiresOn, estimateExpiry(next, next.location, todayIso(new Date(current.addedAt))))
    if (estimate && most && estimate > most) estimate = most
  } else if (wasOpened === null) {
    estimate = current.expiresOn
  } else {
    // Opening cleared or its date corrected: counted again, and never sooner for it.
    estimate = estimateExpiry(next, next.location, from)
    // Unless the date came from that opening.
    if (estimate && current.expiresOn && current.expiresOn > estimate && current.expiresOn !== openedUntil(current, current.location, wasOpened)) estimate = current.expiresOn
  }
  // Renamed in the freezer with its opened day corrected; else forgotten when it is not, or was not, opened.
  const daysLeft = openedOn && left !== null ? { daysLeft: kept(left + daysBetween(wasOpened!, openedOn)) } : noDaysLeft
  return { expiresOn: withOpened(estimate, next, next.location, openedFrom, from), expiryEstimated: true, ...daysLeft }
}

/** "about 3 days", "about 2 weeks"…: the unit and count to show for a number of days. */
export function roughDuration(days: number): { unit: 'days' | 'weeks' | 'months' | 'years'; count: number } {
  if (days < 14) return { unit: 'days', count: Math.max(days, 0) }
  if (days < 60) return { unit: 'weeks', count: Math.round(days / 7) }
  if (days < 730) return { unit: 'months', count: Math.round(days / 30) }
  return { unit: 'years', count: Math.round(days / 365) }
}

/** Food the app doesn't know by name that still keeps well frozen. Others (milk, eggs, lettuce…) stay
 *  out: freezing spoils them, or nothing says it doesn't. */
const FREEZES_BY_CATEGORY: readonly Category[] = ['meat', 'seafood', 'bakery']

/**
 * Whether the app proposes to freeze a food before time away (owner request 2026-12-30): only when
 * the table gives it a time in the freezer, or, for a food it doesn't know, when its kind keeps well
 * there (meat, fish, bread, leftovers). The table leaves out what FoodKeeper doesn't advise freezing
 * (eggs in the shell, sour cream, plant drinks…), so those are to eat instead.
 */
export function freezesWell(food: FoodLike): boolean {
  if (food.category === 'leftovers') return typeof shelfLifeDays(food, 'freezer') === 'number'
  const found = knownFood(food)
  return found ? found.freezer !== undefined : FREEZES_BY_CATEGORY.includes(food.category)
}
