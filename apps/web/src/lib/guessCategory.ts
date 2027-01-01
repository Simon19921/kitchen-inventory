// The category of a food typed by hand (owner request 2026-12-19: "based on the name, it should
// automatically try to place it in the right category"). No AI request: the shelf-life table's
// ~300 foods (English and French names) with their category below, then a few words that name a
// category on their own ("frozen …", "canned …", "… juice"). Unknown names give null and the
// form keeps what it has.
import type { Category, ItemLocation } from '../services/types'
import { findFood, isDry, normalizeFoodName } from './shelfLife'

/** The table's foods (by their first English name) whose category isn't their aisle's. */
const BY_FOOD: Record<string, Category> = {
  // Dairy aisle
  egg: 'eggs',
  'hard boiled egg': 'eggs',
  // Meat aisle
  fish: 'seafood',
  salmon: 'seafood',
  shrimp: 'seafood',
  'smoked salmon': 'seafood',
  'cooked fish': 'seafood',
  surimi: 'seafood',
  'canned tuna': 'seafood',
  'canned salmon': 'seafood',
  anchovy: 'seafood',
  caviar: 'seafood',
  sushi: 'seafood',
  'végé-pâté': 'other',
  // Produce aisle: fruit, and what isn't a vegetable
  apple: 'fruit',
  apricot: 'fruit',
  avocado: 'fruit',
  banana: 'fruit',
  blueberry: 'fruit',
  blackberry: 'fruit',
  cherry: 'fruit',
  lemon: 'fruit',
  coconut: 'fruit',
  cranberry: 'fruit',
  date: 'fruit',
  grape: 'fruit',
  kiwi: 'fruit',
  melon: 'fruit',
  watermelon: 'fruit',
  mango: 'fruit',
  peach: 'fruit',
  pineapple: 'fruit',
  plantain: 'fruit',
  pomegranate: 'fruit',
  strawberry: 'fruit',
  raspberry: 'fruit',
  berry: 'fruit',
  'frozen fruit': 'frozen',
  'dried fruit': 'snacks',
  applesauce: 'fruit',
  'fruit cup': 'snacks',
  'frozen vegetable': 'frozen',
  'frozen fries': 'frozen',
  tofu: 'other',
  miso: 'condiments',
  tempeh: 'other',
  'veggie burger': 'other',
  hummus: 'snacks',
  kimchi: 'condiments',
  // Ready food
  leftover: 'leftovers',
  sandwich: 'leftovers',
  'fish sandwich': 'seafood',
  soup: 'leftovers',
  'cooked pasta': 'leftovers',
  'cooked rice': 'leftovers',
  'cut fruit': 'fruit',
  guacamole: 'condiments',
  'potato salad': 'leftovers',
  'pasta salad': 'leftovers',
  'egg salad': 'leftovers',
  'chicken salad': 'leftovers',
  coleslaw: 'leftovers',
  'fresh salsa': 'condiments',
  quiche: 'leftovers',
  'meat pie': 'leftovers',
  'shepherd pie': 'leftovers',
  meatloaf: 'leftovers',
  'meat sauce': 'leftovers',
  'mashed potato': 'leftovers',
  'spring roll': 'leftovers',
  'rice pudding': 'leftovers',
  'frozen meal': 'frozen',
  'frozen pizza': 'frozen',
  'spaghetti sauce': 'condiments',
  'poutine sauce': 'condiments',
  // Pantry aisle
  flour: 'grains',
  'whole wheat flour': 'grains',
  'cake mix': 'grains',
  'pancake mix': 'grains',
  cornstarch: 'grains',
  cornmeal: 'grains',
  pasta: 'grains',
  'egg noodles': 'grains',
  'fresh pasta': 'grains',
  ravioli: 'grains',
  'mac and cheese': 'grains',
  rice: 'grains',
  'brown rice': 'grains',
  quinoa: 'grains',
  couscous: 'grains',
  oats: 'grains',
  cereal: 'grains',
  granola: 'grains',
  lentil: 'grains',
  'dried beans': 'grains',
  'split peas': 'grains',
  breadcrumbs: 'grains',
  'instant potato': 'grains',
  'stuffing mix': 'grains',
  'baby cereal': 'grains',
  'canned beans': 'canned',
  'tomato paste': 'canned',
  'broth carton': 'canned',
  'coconut milk': 'canned',
  'dry soup mix': 'canned',
  chocolate: 'snacks',
  'granola bar': 'snacks',
  crackers: 'snacks',
  chips: 'snacks',
  pretzels: 'snacks',
  popcorn: 'snacks',
  nuts: 'snacks',
  almond: 'snacks',
  peanut: 'snacks',
  walnut: 'snacks',
  cashew: 'snacks',
  pecan: 'snacks',
  pistachio: 'snacks',
  marshmallow: 'snacks',
  seeds: 'snacks',
  'sesame seeds': 'condiments',
  'baking powder': 'other',
  'baking soda': 'other',
  'cream of tartar': 'other',
  sugar: 'other',
  yeast: 'other',
  cocoa: 'other',
  'baby food': 'other',
  'infant formula': 'other',
}

/** Where the rest of each aisle goes (the pantry's remaining foods are oils, spices and sauces). */
const BY_AISLE: Record<string, Category> = {
  produce: 'produce',
  dairy: 'dairy',
  meat: 'meat',
  bakery: 'bakery',
  pantry: 'condiments',
  frozen: 'frozen',
  beverages: 'beverages',
  other: 'other',
}

/** Words that decide on their own, checked first: "frozen peas", "canned corn", "apple juice". */
const WORDS: [RegExp, Category][] = [
  [/\b(frozen|surgele|congele)\b/, 'frozen'],
  [/\b(canned|can of|tin of|en conserve|en boite|conserve)\b/, 'canned'],
  [/\b(juice|jus|drink|boisson|soda|liqueur|biere|vin)\b/, 'beverages'],
  [/\b(leftover|reste|restant)\b/, 'leftovers'],
]

/** The likely category for a food's name, or null when the name isn't known. */
export function guessCategory(name: string): Category | null {
  const key = normalizeFoodName(name)
  if (key.length < 2) return null
  const food = findFood(name)
  const category = food ? (BY_FOOD[food.names[0]] ?? BY_AISLE[food.aisle] ?? null) : null
  // A name the table knows as a whole wins ("lemon juice" is a condiment, "canned tuna" fish).
  if (food?.names.some((n) => normalizeFoodName(n) === key)) return category
  // Raw meat or fish read inside a longer name keeps it with the meat, whatever bread it comes in: "pork buns", "ham croissant".
  if (food?.aisle === 'meat' && (category === 'meat' || category === 'seafood') && /^(?:bakery|dairy)$/.test(wordsCategory(key) ?? '')) return category
  for (const [re, c] of WORDS) if (re.test(key)) return c
  return category
}

function wordsCategory(key: string): Category | null {
  for (const [re, c] of WORDS) if (re.test(key)) return c
  return null
}

/** For the tests: the foods named in BY_FOOD (each must be a first name in the table). */
export const CATEGORY_FOODS = Object.keys(BY_FOOD)

const PANTRY = new Set<Category>(['grains', 'canned', 'snacks', 'bakery'])

/** Foods (by their first name in the table) kept cold, unlike the rest of their category. */
export const KEPT_COLD = new Set([
  'hummus', 'guacamole', 'fresh salsa', 'kimchi', 'fresh pasta', 'ravioli', 'cheesecake', 'pie crust', 'puff pastry', 'cookie dough', 'waffle',
])

/** Where a food is usually kept, from its kind and its name. `closed`: a package just bought, whose
 *  sauces wait in the pantry. */
export function usualPlace(category: Category, name: string, closed = false): ItemLocation {
  if (category === 'frozen') return 'freezer'
  // Not a can of ravioli, a waffle mix or dry tortellini.
  if (category !== 'canned' && !isDry(name) && KEPT_COLD.has(findFood(name)?.names[0] ?? '')) return 'fridge'
  return PANTRY.has(category) || (closed && category === 'condiments') ? 'pantry' : 'fridge'
}
