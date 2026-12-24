// Online prices from GroceryPulse's free comparison API (owner's lead, 2026-12-18; docs/PRICES.md).
// Terms (grocerypulse.ca/terms, section 4): free, no key, for software comparing prices for a
// person's real shopping; no bulk copying; keep the price dates and never present a chain's
// median as one store's quote. So the phone asks only for the foods on its own list, once a day
// per food, and the screen says where the price comes from and when it was read.
// Nothing here goes to the shared database (CLAUDE.md: no prices in the shared database).
import { clearCache, readCache, writeCache } from './cache'
import { normalizeFoodName } from './shelfLife'
import type { Banner } from '../services/types'

const API = 'https://grocerypulse.ca/api/shopper/compare'

/** The cities GroceryPulse tracks (its /api/shopper/catalog, December 2026). */
export const CITIES = [
  ['montreal', 'Montréal'],
  ['quebec-city', 'Québec'],
  ['ottawa', 'Ottawa'],
  ['toronto', 'Toronto'],
  ['moncton', 'Moncton'],
  ['fredericton', 'Fredericton'],
  ['halifax', 'Halifax'],
  ['charlottetown', 'Charlottetown'],
  ['st-johns', 'St. John’s'],
  ['winnipeg', 'Winnipeg'],
  ['regina', 'Regina'],
  ['saskatoon', 'Saskatoon'],
  ['calgary', 'Calgary'],
  ['edmonton', 'Edmonton'],
  ['vancouver', 'Vancouver'],
  ['victoria', 'Victoria'],
] as const
export type City = (typeof CITIES)[number][0]

/**
 * The chains as GroceryPulse names them. Its answer (2026-12-21): in Montréal and Québec City it
 * leaves Metro out (`uncertain_location`: it can't tie Metro's prices to the city) and doesn't
 * follow Super C (`store_not_in_city`), with no date for either. The request names no store and
 * the app keeps the chains it knows, so a chain it adds later shows up on its own.
 */
const STORE_KEY: Record<Banner, string> = {
  metro: 'metro',
  superc: 'superc',
  maxi: 'maxi',
  iga: 'iga',
  provigo: 'provigo',
  gianttiger: 'gianttiger',
  wholesaleclub: 'wholesaleclub',
  voila: 'voila',
}

/**
 * GroceryPulse's products: id, the size its price is for, and names in English and French
 * (matched as whole words, the longest first, so "chicken thighs" beats "chicken").
 */
const PRODUCTS: [number, string, string][] = [
  [1, '4 L', 'milk|lait|milk 2|lait 2'],
  [2, '454 g', 'butter|beurre'],
  [3, '12', 'egg|eggs|oeuf|oeufs'],
  [4, '400 g', 'cheese|fromage|cheddar'],
  [5, '750 g', 'yogurt|yoghurt|yogourt|yaourt|greek yogurt|yogourt grec'],
  [6, '250 g', 'cream cheese|fromage a la creme|philadelphia'],
  [7, '1 kg', 'chicken|poulet|chicken breast|chicken breasts|poitrine de poulet|poitrines de poulet|blanc de poulet|chicken breast fillet|chicken breast filet|filet de poitrine de poulet|filets de poitrine de poulet'],
  [8, '1 kg', 'ground beef|boeuf hache|beef|boeuf|steak hache'],
  [9, '1 kg', 'pork|porc|pork chop|pork chops|cotelette de porc|cotelettes de porc|cotes de porc'],
  [10, '375 g', 'bacon|bacon tranche'],
  [11, '1 kg', 'salmon|saumon|filet de saumon'],
  [12, '170 g', 'tuna|thon|canned tuna|thon en conserve'],
  [13, '675 g', 'bread|pain|white bread|pain blanc|pain tranche'],
  [14, '675 g', 'whole wheat bread|pain de ble entier|pain brun|pain integral'],
  [15, '6', 'bagel|bagels'],
  [16, '6', 'english muffin|english muffins|muffin anglais|muffins anglais'],
  [17, '8', 'hamburger bun|hamburger buns|pain hamburger|pains hamburger|pains a hamburger'],
  [18, '1 kg', 'banana|bananas|banane|bananes'],
  [19, '2 kg', 'apple|apples|pomme|pommes'],
  [20, '454 g', 'strawberry|strawberries|fraise|fraises'],
  [21, '1 kg', 'orange|oranges'],
  [22, '454 g', 'blueberry|blueberries|bleuet|bleuets'],
  [23, '4.5 kg', 'potato|potatoes|patate|patates|pomme de terre|pommes de terre'],
  [24, '1.36 kg', 'onion|onions|oignon|oignons'],
  [25, '908 g', 'carrot|carrots|carotte|carottes'],
  [26, '1', 'broccoli|brocoli'],
  [27, '1 kg', 'tomato|tomatoes|tomate|tomates'],
  [28, '1', 'lettuce|laitue|romaine|romaine lettuce|laitue romaine'],
  [29, '2 kg', 'rice|riz|white rice|riz blanc'],
  [30, '900 g', 'pasta|pates|spaghetti|spaghettis'],
  [31, '796 mL', 'canned tomatoes|diced tomatoes|tomates en conserve|tomates en des'],
  [32, '1 kg', 'peanut butter|beurre d arachide|beurre de peanut'],
  [33, '946 mL', 'oil|huile|canola oil|huile de canola|vegetable oil|huile vegetale'],
  [34, '2 kg', 'sugar|sucre|white sugar|sucre blanc'],
  [35, '2.5 kg', 'flour|farine'],
  [36, '1', 'pizza|frozen pizza|pizza surgelee'],
  [37, '750 g', 'frozen vegetables|mixed vegetables|legumes surgeles|legumes congeles|macedoine'],
  [38, '1 L', 'ice cream|creme glacee'],
  [39, '700 g', 'chicken nuggets|nuggets|croquettes de poulet'],
  [40, '2.63 L', 'juice|jus|orange juice|jus d orange'],
  [41, '300 g', 'coffee|cafe|ground coffee|cafe moulu'],
  [42, '72', 'tea|tea bags|sachets de the|the noir|the vert'],
  [43, '2 L', 'coke|coca cola|cola'],
  [44, '24', 'water|eau|bottled water|bouteilles d eau'],
  [45, '6', 'paper towel|paper towels|essuie tout'],
  [46, '12', 'toilet paper|papier toilette|papier hygienique'],
  [47, '535 mL', 'dish soap|savon a vaisselle'],
  [48, '1.47 L', 'laundry detergent|detergent|detergent a lessive|savon a linge'],
  [49, '40', 'garbage bags|sacs a ordures|sacs poubelle'],
  [50, '1 kg', 'chicken thigh|chicken thighs|cuisse de poulet|cuisses de poulet|haut de cuisse|hauts de cuisse'],
  [101, '1', 'cucumber|concombre|english cucumber|concombre anglais'],
  [102, '142 g', 'spinach|epinard|epinards|baby spinach|bebes epinards'],
  [103, '3', 'garlic|ail'],
  [104, '1 kg', 'ginger|gingembre'],
  [105, '1', 'green onion|green onions|oignon vert|oignons verts|echalote|echalotes'],
  [106, '1', 'lemon|lemons|citron|citrons'],
  [107, '1 kg', 'sweet potato|sweet potatoes|patate douce|patates douces'],
  [108, '1 kg', 'bell pepper|red pepper|poivron|poivrons|poivron rouge'],
  [109, '227 g', 'mushroom|mushrooms|champignon|champignons'],
  [110, '1', 'avocado|avocados|avocat|avocats'],
  [111, '1 kg', 'bok choy|pak choi'],
  [112, '1 kg', 'napa cabbage|chou nappa|chou chinois'],
  [113, '454 g', 'tofu'],
  [114, '1.75 L', 'oat milk|oat beverage|boisson d avoine|lait d avoine'],
  [115, '1.89 L', 'almond milk|almond beverage|boisson d amande|lait d amande'],
  [116, '200 g', 'feta|feta cheese|fromage feta'],
  [117, '400 g', 'cheese slices|processed cheese|tranches de fromage|fromage en tranches'],
  [118, '350 g', 'paneer|paneer cheese|fromage paneer'],
  [119, '227 g', 'hummus|houmous'],
  [120, '1 kg', 'drumstick|drumsticks|pilon de poulet|pilons de poulet'],
  [121, '1 kg', 'chicken wings|ailes de poulet|ailes'],
  [122, '1 kg', 'ground pork|porc hache'],
  [123, '1 kg', 'pork belly|flanc de porc|poitrine de porc'],
  [124, '175 g', 'ham|jambon|sliced ham|jambon tranche'],
  [125, '450 g', 'hot dog|hot dogs|wiener|wieners|saucisse a hot dog|saucisses a hot dog'],
  [126, '650 mL', 'pasta sauce|tomato sauce|sauce tomate|sauce pour pates|sauce a spaghetti'],
  [127, '200 g', 'mac and cheese|macaroni and cheese|kraft dinner|macaroni au fromage'],
  [128, '400 g', 'cereal|cereales|cheerios'],
  [129, '1 kg', 'oats|oatmeal|gruau|flocons d avoine'],
  [130, '540 mL', 'chickpeas|pois chiches'],
  [131, '540 mL', 'kidney beans|red beans|haricots rouges'],
  [132, '900 g', 'lentils|lentilles|red lentils|lentilles rouges'],
  [133, '1 L', 'soy sauce|sauce soya|sauce soja'],
  [134, '1 L', 'ketchup'],
  [135, '1 L', 'olive oil|huile d olive'],
  [136, '4 kg', 'basmati|basmati rice|riz basmati'],
  [137, '4 kg', 'jasmine rice|riz jasmin'],
  [138, '8', 'hot dog buns|pains hot dog|pains a hot dog'],
  [139, '1.89 L', 'apple juice|jus de pomme'],
  [140, '1 kg', 'fries|french fries|frite|frites|frites surgelees'],
]

type Entry = { id: number; size: string; words: string }
let entries: Entry[] | null = null
function table(): Entry[] {
  if (!entries) {
    entries = PRODUCTS.flatMap(([id, size, names]) => names.split('|').map((n) => ({ id, size, words: ` ${normalizeFoodName(n)} ` })))
    entries.sort((a, b) => b.words.length - a.words.length)
  }
  return entries
}

/**
 * Words that may sit beside a product's name without making it another food: size, how it
 * is prepared or packed. Anything else ("broth", "coconut", "paste", "ground") means no price:
 * a wrong price is worse than none. Narrower than lib/recipes.ts's sameFood, which is about what
 * can be cooked with, not what costs the same.
 */
const HARMLESS = new Set(
  normalizeFoodName(
    'fresh organic natural local quebec canadian ripe raw baby whole large small medium big jumbo extra lean ' +
      'sliced chopped yellow plain firm gala mcintosh cortland empire clove head bunch bag pack package dozen ' +
      'salted unsalted skim skimmed partly homogenized granulated all purpose virgin atlantic old mild sharp of the ' +
      'g kg ml l lb lbs oz x ' +
      'frais fraiche biologique bio québécois canadien mûr cru entier entière gros grosse petit petite moyen moyenne maigre mi ' +
      'sans avec tranché tranchée tranche jaune nature ferme gousse sac paquet douzaine ' +
      'salé salée non demi sel écrémé écrémée partiellement homogénéisé granulé tout usage vierge atlantique fort doux ' +
      'de du des d le la les a',
  ).split(' '),
)
/** A cut's words and phrases, by product: beside any other food they make it something else
 *  ("beef filet", "chicken skin"). */
const BONES = 'boneless|skinless|désossé|désossée|sans os|avec os|sans peau|avec peau|bone in|skin on'
const CUTS: Record<number, string> = {
  7: `${BONES}|breast|poitrine`,
  9: 'boneless|skinless|désossé|désossée|sans os|avec os|bone in',
  11: `${BONES}|fillet|filet`,
  50: `${BONES}|fillet|filet`,
  120: 'sans peau|avec peau|bone in|skin on|skinless',
  121: 'sans peau|avec peau|bone in|skin on',
}
/** Meat and fish: a whole one is not what is priced (whole milk is). */
const MEAT = new Set([7, 8, 9, 10, 11, 12, 50, 120, 121, 122, 123, 124])
const WHOLE = new Set(['whole', 'entier', 'entiere'])
/**
 * Harmless words that name another food beside one product: "petit lait" is whey, "petits pains"
 * are rolls, "petit beurre" is a biscuit, "jaune d'œuf" is the yolk. Read on the normalized name.
 */
const OTHER_FOOD: Record<number, RegExp> = {
  1: /\bpetit lait\b/,
  2: /\bpetit beurre\b/,
  3: /\bjaune\b/,
  13: /\bpetit pain\b/,
  14: /\bpetit pain\b/,
}
/** "2", "454g", "1l": a size or a percentage. */
const SIZE = /^\d+(g|kg|ml|l|lb|oz|x)?$/

/** The GroceryPulse product for a shopping-list name, or null (then only typed prices). */
export function matchProduct(name: string): { id: number; size: string } | null {
  const text = ` ${normalizeFoodName(name)} `
  const hit = table().find((e) => {
    if (!text.includes(e.words) || OTHER_FOOD[e.id]?.test(text)) return false
    // The other words: another name of the same product ("cheddar cheese"), or harmless.
    let rest = table().reduce((left, other) => (other.id === e.id ? left.split(other.words).join(' ') : left), text)
    for (const cut of CUTS[e.id]?.split('|') ?? []) rest = rest.split(` ${normalizeFoodName(cut)} `).join(' ')
    return rest.split(' ').every((w) => !w || (HARMLESS.has(w) && !(MEAT.has(e.id) && WHOLE.has(w))) || SIZE.test(w))
  })
  return hit ? { id: hit.id, size: hit.size } : null
}

/** A price's date: a day alone ("2026-12-17") is noon here, not UTC midnight (the day before in Québec). */
export const parseDay = (at: string) => new Date(/^\d{4}-\d{2}-\d{2}$/.test(at) ? `${at}T12:00:00` : at)

/** One chain's price for one product, as GroceryPulse read it from the chain's website. */
export type OnlinePrice = { price: number; onSale: boolean; at: string; url: string | null }
type Answer = { day: string; byStore: Record<string, OnlinePrice> }

const today = () => new Date().toISOString().slice(0, 10)
const cacheKey = (city: City, id: number) => `gp:${city}:${id}`
const inFlight = new Map<string, Promise<Answer | null>>()
/** Under the 8 s a store gets (lib/prices quotesFor), so a weak signal doesn't lose the typed prices too. */
const ASK_TIMEOUT_MS = 5000

type StoreRow = {
  key: string
  totalCad: number
  pricedItemIds: number[]
  onSaleItemIds: number[]
  itemObservationDates: { itemId: number; observedAt: string }[]
  storeLinks: { itemId: number; url: string }[]
}

async function ask(city: City, id: number, fetcher: typeof fetch): Promise<Answer | null> {
  // A timer rather than AbortSignal.timeout, which older phones lack. It covers reading the answer too.
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), ASK_TIMEOUT_MS)
  let body: { stores?: StoreRow[] }
  try {
    const res = await fetcher(`${API}?city=${encodeURIComponent(city)}&items=${id}`, { headers: { accept: 'application/json' }, signal: abort.signal })
    if (!res.ok) return null
    body = (await res.json()) as { stores?: StoreRow[] }
  } finally {
    clearTimeout(timer)
  }
  const byStore: Record<string, OnlinePrice> = {}
  for (const s of body.stores ?? []) {
    if (!s.pricedItemIds?.includes(id) || typeof s.totalCad !== 'number') continue
    byStore[s.key] = {
      price: s.totalCad,
      onSale: s.onSaleItemIds?.includes(id) ?? false,
      at: s.itemObservationDates?.find((d) => d.itemId === id)?.observedAt ?? new Date().toISOString(),
      url: s.storeLinks?.find((l) => l.itemId === id)?.url ?? null,
    }
  }
  return { day: today(), byStore }
}

/**
 * Every chain's price for one product in a city: kept on this phone for the day, and asked
 * once even when several stores want it at the same time. Null when GroceryPulse can't answer.
 */
export async function onlinePrices(city: City, id: number, fetcher: typeof fetch = fetch): Promise<Answer | null> {
  const key = cacheKey(city, id)
  const kept = readCache<Answer>(key)
  if (kept?.day === today()) return kept
  let pending = inFlight.get(key)
  if (!pending) {
    pending = ask(city, id, fetcher)
      .then((a) => {
        if (a) writeCache(key, a)
        return a
      })
      .catch(() => null)
      .finally(() => inFlight.delete(key))
    inFlight.set(key, pending)
  }
  return pending
}

/** The chain's price for a list name in the chosen city, or null. */
export async function onlinePrice(city: City, banner: Banner, name: string, fetcher: typeof fetch = fetch): Promise<(OnlinePrice & { size: string }) | null> {
  const store = STORE_KEY[banner]
  const product = matchProduct(name)
  if (!store || !product) return null
  const answer = await onlinePrices(city, product.id, fetcher)
  const p = answer?.byStore[store]
  return p ? { ...p, size: product.size } : null
}

// ---- The city, chosen on this phone ------------------------------------------------------------

const CITY_KEY = 'prices:city'
export function savedCity(): City | null {
  const c = readCache<string>(CITY_KEY)
  return CITIES.some(([slug]) => slug === c) ? (c as City) : null
}
export function saveCity(city: City | null) {
  if (city) writeCache(CITY_KEY, city)
  else clearCache(CITY_KEY)
}
