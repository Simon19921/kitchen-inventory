// After a groceries photo (owner idea, 2026-12-18): the shopping list lines that name food just
// bought, to tick them off. A line matches when every word of it (amounts and units aside) is in
// the bought food's name: "Milk" or "Lait 2 %" match "Milk 2%" bought, but "Cream cheese" on the
// list doesn't match "Cheese" bought. The AI's English name is checked too. Two names the food table
// knows as different foods don't match ("Butter" isn't "Peanut butter"), but a cut is still its meat.
// Nor is a food that only flavours or fills another one ("Sauce aux tomates" isn't "Tomates").
import type { ShoppingItem } from '../services/types'
import { countsFor } from './atHome'
import { findFood, normalizeFoodName } from './shelfLife'

const UNIT = /^(\d.*|l|ml|g|kg|lb|lbs|oz|x|pack|paquet|dozen|douzaine|format|de|of|d|du|des|la|le|the|a)$/

function core(name: string): string[] {
  return normalizeFoodName(name)
    .split(' ')
    .filter((w) => w && !UNIT.test(w))
}

type Food = NonNullable<ReturnType<typeof findFood>>

/** Foods the table keeps apart for their dates, though one is just a more precise name for the other. */
const FAMILIES = [
  ['cheese', 'shredded cheese', 'sliced cheese', 'parmesan', 'brie'],
  ['syrup', 'maple syrup'],
  ['coffee cream', 'whipping cream'],
  ['juice', 'orange juice'],
  ['tomato', 'cherry tomato'],
  ['fresh pasta', 'ravioli'],
  ['bread', 'brioche'],
  // A "Burgers" line: patties or the meal.
  ['sandwich', 'fish sandwich', 'ground beef', 'ground chicken', 'chicken', 'veggie burger'],
]
const sameKind = (a: Food, b: Food) =>
  a === b || (a.aisle === 'meat' && b.aisle === 'meat') || FAMILIES.some((f) => f.includes(a.names[0]) && f.includes(b.names[0]))

/** After one of these, a name says what a product is made of or tastes like. */
const LINK = /\b(?:de|d|du|des|au|aux|a la|a l|saveur|with|flavou?red|flavou?r)\b/g
/** Products the food table doesn't know by that first word. */
const PRODUCTS = [
  'sauce', 'boisson', 'limonade', 'tartinade', 'trempette', 'vinaigrette', 'barre', 'galette', 'croustade', 'croquette', 'puree', 'dessert', 'pouding',
  'gaufre', 'crepe',
]
/** "Conserve de thon", "Fromage de chèvre", "Noix de cajou": the food is what follows. */
const KIND_OF = /^(?:conserve|fromage|noix?)$/ // "noix" is cleaned up to "noi"
/** So is a bar of chocolate, butter or cheese, and a meat patty. */
const SHAPE_OF = /^(?:barre d[eu]? (?:chocolat|beurre|fromage)|(?:galette|boulette) (?:d[eu]?|aux?|a la) (?:boeuf|porc|veau|dinde|dindon|poulet|viande))\b/
/** Named like a butter, but another food; the table has no entry for it. */
const NOT_BUTTER = /\b(?:beurre d erable|maple butter)\b/

/** The line's food is only named as an ingredient or a flavour of the bought product. */
function onlyAnIngredient(line: string, name: string): boolean {
  const words = core(line)
  const food = findFood(line)
  const full = normalizeFoodName(name)
  if (NOT_BUTTER.test(full) && !words.some((w) => w === 'erable' || w === 'maple')) return true
  let last = 0
  return [...full.matchAll(LINK)].some((link) => {
    const before = full.slice(0, link.index)
    const after = full.slice(link.index + link[0].length)
    // English puts the flavour first: "chicken flavoured noodles".
    const flipped = link[0].startsWith('flavo') && core(after).length > 0
    const product = flipped ? after.trim() : before.slice(last).trim()
    const added = flipped ? before : after
    last = link.index + link[0].length
    if (words.some((w) => core(flipped ? after : before).includes(w))) return false
    if (link.index === full.search(LINK) && SHAPE_OF.test(full)) return false
    if (KIND_OF.test(product) && /^d[eu]?s?$/.test(link[0])) return false
    const made = findFood(product)
    if (made ? food && sameKind(made, food) : !PRODUCTS.includes(product.split(' ')[0])) return false
    const inside = findFood(added)
    return words.every((w) => core(added).includes(w)) || Boolean(food && inside && sameKind(inside, food))
  })
}

/** The unchecked lines that the bought food covers. `exact`: foods that count only under their own name. */
export function boughtLines(list: readonly ShoppingItem[], bought: readonly { name: string; canonicalName?: string | null }[], exact: readonly string[] = []): ShoppingItem[] {
  const items = bought.map((b) => {
    const names = [b.name, b.canonicalName ?? ''].filter(Boolean)
    // Either name may tell the food: in "Yogourts à la vanille" the table reads vanilla, in the English name yogurt.
    return { name: b.name, names, words: names.map((n) => new Set(core(n))), foods: names.map((n) => findFood(n)).filter((f) => f !== null) }
  })
  return list.filter((line) => {
    if (line.checked) return false
    const words = core(line.name)
    // "Boulettes" alone: any of them, in sauce, with cheese or of tofu.
    const food = /^(?:meatball|boulette)$/.test(normalizeFoodName(line.name)) ? null : findFood(line.name)
    return (
      words.length > 0 &&
      items.some(
        (i) =>
          countsFor(line.name, i.name, exact) &&
          i.words.some((n) => words.every((w) => n.has(w))) &&
          !(food && i.foods.length && !i.foods.some((f) => sameKind(f, food))) &&
          // Either name may give it away: the other one must not bring the tick back.
          !i.names.some((n) => onlyAnIngredient(line.name, n)),
      )
    )
  })
}
