import { fold } from './proposals'
import { remember } from './remember'
import type { Category, InventoryItem, Recipe } from '../services/types'

/** An ingredient that names no particular food ("meat", "fromage au choix"): how it is cooked, and
 *  whether the household has some, depends on which one is used (owner requests 2026-12-23). */
export type AnyFood = 'meat' | 'poultry' | 'fish' | 'protein' | 'vegetables' | 'fruit' | 'cheese' | 'pasta' | 'beans' | 'nuts' | 'herbs' | 'broth'

/** The time and the safe temperature depend on the choice: always asked. The others wait folded. */
export const COOKED_BY_KIND: readonly AnyFood[] = ['meat', 'poultry', 'fish', 'protein']
/** Several can go in the same dish. */
export const SEVERAL: readonly AnyFood[] = ['vegetables', 'fruit', 'cheese', 'nuts', 'herbs']

const WORDS: Record<AnyFood, string> = {
  meat: 'meat meats viande viandes',
  poultry: 'poultry volaille volailles',
  fish: 'fish seafood poisson poissons',
  protein: 'protein proteins proteine proteines',
  vegetables: 'vegetable vegetables veggies veggie legume legumes',
  fruit: 'fruit fruits',
  cheese: 'cheese cheeses fromage fromages',
  pasta: 'pasta pastas noodle noodles pates nouille nouilles',
  beans: 'beans legumineuse legumineuses',
  nuts: 'nut nuts',
  herbs: 'herb herbs herbes',
  broth: 'broth stock bouillon',
}
const KINDS = new Map(Object.entries(WORDS).flatMap(([kind, list]) => list.split(' ').map((w) => [w, kind as AnyFood] as const)))

const set = (s: string) => new Set(s.split(' '))
/** Words that don't say which one: "any meat of your choice" is still any meat. "Smoked meat",
 *  "mixed vegetables" and "fish sauce" are foods of their own: their words are not here. */
const SAYS_NOTHING = set(
  'any some the a of or your favorite favourite preferred choice choose thawed cooked leftover diced cubed chopped sliced shredded grated piece pieces cut cuts strips cubes ' +
    'au aux de du des d la le les l un une en ou votre vos choix prefere preferee preferes preferees decongelee decongeles cuit cuite cuits cuites coupe coupee coupes tranche tranchee tranches ' +
    'rape rapee effiloche effilochee morceau morceaux cube lanieres reste restes varies variees',
)
/** Says nothing of these only: "white beans", "fromage blanc" and "fromage frais" are foods. */
const OF_KIND: Partial<Record<AnyFood, Set<string>>> = {
  meat: set('ground minced lean raw fresh frozen white red boneless stew stewing haches hachee hache cru crue fraiche surgelee maigre blanche rouge desossee ragout'),
  poultry: set('ground minced raw fresh frozen boneless skinless hachee crue fraiche surgelee desossee'),
  fish: set('raw fresh frozen white boneless skinless fillet fillets filet filets cru frais surgele surgeles blanc blancs'),
  protein: set('lean raw maigre maigres'),
  vegetables: set('raw fresh frozen seasonal season saison crus frais surgeles'),
  fruit: set('fresh frozen seasonal season saison frais surgeles'),
  pasta: set('short long dry dried fresh small courtes longues seches fraiches petites'),
  beans: set('canned dried conserve seches'),
  nuts: set('raw roasted'),
  herbs: set('fresh dried fines fraiches sechees'),
  broth: set('hot warm chaud'),
}

export const anyFood = remember((name: string): AnyFood | null => {
  // Without its accents, "pâtés" would read as pasta.
  if (/pâté/i.test(name)) return null
  const all = fold(name).replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ')
  const kinds = [...new Set(all.flatMap((w) => KINDS.get(w) ?? []))]
  if (!kinds.length) return null
  // "Meat or fish": either one. Other pairs ("fruit and nut") say more than one food.
  if (kinds.length > 1 && !kinds.every((k) => COOKED_BY_KIND.includes(k))) return null
  if (!all.every((w) => KINDS.has(w) || SAYS_NOTHING.has(w) || kinds.some((k) => OF_KIND[k]?.has(w)))) return null
  return kinds.length > 1 ? 'protein' : kinds[0]
})

/** The first ingredient to choose, those that change the cooking first. One the AI already took
 *  from the inventory ("Cheese", the household's cheddar) is chosen. */
export function firstAnyFood(recipe: Recipe, items: InventoryItem[]): { name: string; kind: AnyFood } | null {
  const chosen = (id: string | null) => items.some((i) => i.id === id && !anyFood(i.name))
  const open = recipe.ingredients.flatMap((g) => {
    const kind = g.status === 'staple' || chosen(g.itemId) ? null : anyFood(g.name)
    return kind ? [{ name: g.name, kind }] : []
  })
  return open.find((o) => COOKED_BY_KIND.includes(o.kind)) ?? open[0] ?? null
}

/** Which of the household's food is of a kind, by its category and its name (the AI's English
 *  one too). Accents folded. */
const IS: Record<AnyFood, (category: string, names: string) => boolean> = {
  meat: (c) => c === 'meat',
  poultry: (c, n) => c === 'meat' && /\b(chicken|turkey|duck|goose|quail|poulet|poule|dinde|dindon|canard|oie|caille)/.test(n),
  fish: (c) => c === 'seafood',
  protein: (c) => c === 'meat' || c === 'seafood',
  vegetables: (c, n) => c === 'produce' && !/\b(garlic|onion|shallot|ginger|herb|parsley|cilantro|basil|ail\b|oignon|echalote|gingembre|persil|coriandre|basilic)/.test(n),
  fruit: (c) => c === 'fruit',
  cheese: (c, n) => c === 'dairy' && /\b(cheese|cheddar|mozzarella|parmesan|feta|brie|gouda|gruyere|swiss|provolone|havarti|bocconcini|camembert|emmental|ricotta|fromage|oka)\b/.test(n) && !/cream cheese|fromage a la creme/.test(n),
  pasta: (_c, n) => /\b(pasta|pates|spaghetti|penne|macaroni|fusilli|rotini|linguine|fettuccine|farfalle|rigatoni|orzo|noodles?|nouilles?|vermicelli|ramen|udon)\b/.test(n) && !/\b(sauce|soup|soupe)\b/.test(n),
  beans: (_c, n) => /\b(beans?|lentils?|chickpeas?|haricots?|lentilles?|pois chiches?|feves?)\b/.test(n) && !/\b(green beans?|haricots? verts?|coffee|cafe|jelly|vanilla|vanille|sprouts?)\b/.test(n),
  nuts: (_c, n) => /\b(almonds?|walnuts?|pecans?|cashews?|pistachios?|hazelnuts?|peanuts?|amandes?|noix|pacanes?|pistaches?|noisettes?|arachides?|cacahuetes?)\b/.test(n) && !/\b(butter|beurre|milk|lait|coco|coconut|muscade|oil|huile)\b/.test(n),
  herbs: (_c, n) => /\b(parsley|cilantro|basil|thyme|rosemary|oregano|dill|mint|chives|sage|persil|coriandre|basilic|thym|romarin|origan|aneth|menthe|ciboulette|sauge)\b/.test(n) && !/\b(sauce|tea|the|candy)\b/.test(n),
  broth: (_c, n) => /\b(broth|stock|bouillon)\b/.test(n),
}

/** The household's food of that kind. "Meat" in the inventory names none either: left out. */
export function foodsOfKind(kind: AnyFood, items: InventoryItem[]): InventoryItem[] {
  return items.filter((i) => i.status !== 'used_up' && i.category !== 'leftovers' && !anyFood(i.name) && IS[kind](i.category, `${fold(i.name)} ${fold(i.canonicalName)}`))
}

/** Poultry before meat, broth before both ("chicken broth" is broth). */
const BY_ONE: AnyFood[] = ['broth', 'poultry', 'meat', 'fish', 'cheese', 'pasta', 'beans', 'nuts', 'herbs']

/** Which kind a named food is ("cheddar" is a cheese), by the same rules as the household's food.
 *  Vegetables and fruit are left out: one is rarely as good as another. */
export function kindOfFood(name: string, category: Category | null): AnyFood | null {
  return BY_ONE.find((k) => IS[k](category ?? 'other', fold(name))) ?? null
}
