// Where a line of the shopping list is found in a Québec grocery store: from the name, in English
// or French. Words the shelf-life table doesn't know (household goods, dishes, brands) come first,
// then the table's own aisle; the rest is "other".
import { byName } from './inventory'
import { AISLES, findFood, normalizeFoodName, type Aisle } from './shelfLife'

export { AISLES, type Aisle }

/** Tried in order on the name as normalizeFoodName writes it: no accents, no plural s or x. */
const WORDS: [Aisle, RegExp][] = [
  [
    'household',
    new RegExp(
      '\\b(' +
        [
          // Paper, bags and wraps
          'papier (de )?toilette', 'papier hygienique', 'papier (d )?(aluminium|alu|parchemin|cire)', 'essuie tout', 'mouchoir', 'serviette (de table|en papier|hygienique)',
          'toilet paper', 'toilet roll', 'paper towel', 'tissue', 'kleenex', 'napkin', 'parchment', 'wax paper', '(aluminum|aluminium|tin) foil', 'plastic wrap', 'saran', 'pellicule',
          'sac (a|de|pour) (la )?(poubelle|ordure|compost|dechet|recyclage|congelation|congelateur|sandwich)', '(garbage|trash|compost|recycling|freezer|sandwich) bag', 'ziploc',
          // Cleaning and laundry
          'savon', 'soap', 'detergent', 'lessive', 'laundry', 'assouplissant', 'fabric softener', 'dryer sheet', 'javel', 'bleach', 'nettoyant', 'cleaner', 'eponge', 'sponge(?! cake)', 'dishwasher', 'lave vaisselle', 'lingette', 'wipe',
          // Care and pharmacy
          'shampoing', 'shampooing', 'shampoo', 'revitalisant', 'conditioner', 'dentifrice', 'toothpaste', 'brosse a dent', 'toothbrush', 'soie dentaire', 'floss', 'rince bouche', 'mouthwash', 'deodorant', 'rasoir', 'razor', 'creme (solaire|a raser|a main)', 'sunscreen', 'shaving', 'gel douche', 'body wash', 'lotion', 'tampon', 'coton tige',
          'vitamine', 'vitamin(?! water)', 'advil', 'tylenol', 'ibuprofene', 'ibuprofen', 'medicament', 'couche', 'diaper',
          // Pets and the house
          'litiere', 'litter', 'nourriture (a|pour) (le )?(chat|chien)', '(cat|dog|pet) (food|treat)', 'pile', 'batterie', 'battery', 'ampoule', 'light ?bulb', 'chandelle', 'candle', 'allumette',
        ].join('|') +
        ')\\b',
    ),
  ],
  ['frozen', /\b(frozen|surgele|congele)/],
  // Made from a food, but not kept with it: jam isn't with the fruit, nor fish sticks with the fish.
  ['pantry', /\b(sauce|applesauce|gravy|alfredo|compote|confiture|jam|marmalade|marmelade|poudre|powder|fecule|starch|tartar|tartre)\b/],
  ['pantry', /\b(condensed|evaporated) milk|lait (condense|evapore|concentre)|chocolat au lait|rice cake|galette de riz|ice cream cone|cornet\b/],
  ['frozen', /\b(fish (stick|finger)|batonnet de poisson|(egg|spring) roll|rouleau (imperial|imperiaux|de printemp))\b/],
  ['frozen', /\b(yogourt|yaourt) (grec )?glace\b|\b(barre glacee|glace) au (yogourt|yaourt)\b/],
  ['dairy', /\b(yogourt|yogurt|yaourt|pizza cheese|fromage (a |de )?pizza)\b/],
  ['bakery', /\b(pizza dough|pate a pizza)\b|^pain\b(?! de viande)/],
  ['bakery', /\bpain (a |de )?(hot|hamburger|burger)|\b(hot dog|hamburger|burger) bun/],
  ['pantry', /\b(canned|tinned|en conserve|en boite)\b/],
  ['frozen', /\b(pizza|frite|french fry|french frie|nugget|croquette de poulet|tourtiere|popsicle|pogo)\b/],
  ['pantry', /\b(soupe|soup|bonbon|candy|candie|collation|snack|puree (de |pour )?bebe)\b/],
  ['pantry', /^(flocon d |farine d )?avoine$|^(rolled |quick )?oat$/],
  ['beverages', /\b(coke|coca cola|pepsi|sprite|7 ?up|ginger ale|gatorade|kombucha|boisson)\b/],
  ['produce', /^(fruit|legume|vegetable|veggie|salad|guacamole|tzatziki|edamame)$/],
  ['meat', /^(viande|meat)$|\b(cotelette|chop)\b/],
]

export function aisleOf(name: string): Aisle {
  const key = normalizeFoodName(name)
  return WORDS.find(([, words]) => words.test(key))?.[0] ?? findFood(name)?.aisle ?? 'other'
}

/** The household's order, with only the aisles the app knows, each once; the ones it lacks come last. */
export function orderedAisles(saved: readonly string[]): Aisle[] {
  const known = saved.filter((a, i): a is Aisle => (AISLES as readonly string[]).includes(a) && saved.indexOf(a) === i)
  return [...known, ...AISLES.filter((a) => !known.includes(a))]
}

/** The aisles picked by hand for the usuals, by food name: a line with that name follows it. */
export function pickedAisles(usuals: readonly { name: string; aisle?: string | null }[]): Map<string, Aisle> {
  const picked = new Map<string, Aisle>()
  for (const u of usuals) if ((AISLES as readonly string[]).includes(u.aisle ?? '')) picked.set(normalizeFoodName(u.name), u.aisle as Aisle)
  return picked
}

export function byAisle<T extends { name: string }>(lines: readonly T[], order: readonly Aisle[], picked: Map<string, Aisle>): { aisle: Aisle; list: T[] }[] {
  const at = new Map(lines.map((l) => [l, picked.get(normalizeFoodName(l.name)) ?? aisleOf(l.name)]))
  return order.map((aisle) => ({ aisle, list: lines.filter((l) => at.get(l) === aisle).sort((a, b) => byName(a, b)) })).filter((g) => g.list.length > 0)
}
