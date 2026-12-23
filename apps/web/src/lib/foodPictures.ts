import type { Category } from '../services/types'
import { aisleOf, type Aisle } from './aisles'
import { markPate } from './shelfLife'

/**
 * A picture for each food (owner request 2026-12-20, "really nice images" as in the mockup):
 * Microsoft Fluent Emoji 3D (MIT licence, src/assets/food3d/LICENSE, made by
 * data/food-pictures/build.py). Never a photo of the household's food.
 *
 * The food's English key and its name (English or French) are searched for these words; the
 * longest word found wins ("peanut butter" before "butter", "sweet potato" before "potato").
 * Accents and case are ignored, and each word may take a plural s or x. No word: the category's picture.
 */
const RULES: [picture: string, words: string[]][] = [
  // Dairy and eggs
  ['glass_of_milk', ['milk', 'lait', 'cream', 'creme', 'buttermilk', 'babeurre', 'kefir', 'eggnog', 'lait de poule']],
  ['bowl_with_spoon', ['yogurt', 'yoghurt', 'yogourt', 'yaourt', 'cereal', 'cereale', 'oatmeal', 'gruau', 'granola', 'muesli', 'porridge', 'cottage']],
  ['cheese_wedge', ['cheese', 'fromage', 'cheddar', 'mozzarella', 'parmesan', 'parmigiano', 'brie', 'camembert', 'feta', 'ricotta', 'gouda', 'swiss', 'suisse', 'emmental', 'gruyere', 'halloumi', 'mascarpone', 'oka', 'havarti', 'provolone', 'cheese curd', 'fromage en grain']],
  ['butter', ['butter', 'beurre', 'margarine', 'ghee']],
  ['egg', ['egg', 'oeuf', 'œuf']],
  // Meat and fish
  ['poultry_leg', ['chicken', 'poulet', 'turkey', 'dinde', 'duck', 'canard', 'drumstick', 'pilon', 'wing', 'aile', 'volaille', 'poultry']],
  ['cut_of_meat', ['beef', 'boeuf', 'bœuf', 'steak', 'pork', 'porc', 'veal', 'veau', 'lamb', 'agneau', 'ground meat', 'viande', 'hache', 'roast', 'roti', 'roti de', 'tenderloin', 'filet mignon', 'chop', 'cotelette', 'venison', 'cerf', 'bison', 'meat']],
  ['meat_on_bone', ['rib', 'cote leve', 'cotes levees', 'ribs', 'bone']],
  ['bacon', ['bacon', 'ham', 'jambon', 'prosciutto', 'pancetta', 'salami', 'pepperoni', 'deli', 'charcuterie', 'smoked meat', 'viande fumee', 'cold cut', 'pâté', 'terrine', 'rillettes']],
  ['hot_dog', ['sausage', 'saucisse', 'saucisson', 'hot dog', 'hotdog', 'wiener', 'chorizo', 'merguez', 'kielbasa']],
  ['fish', ['fish', 'poisson', 'salmon', 'saumon', 'cod', 'morue', 'tilapia', 'haddock', 'aiglefin', 'sole', 'trout', 'truite', 'tuna', 'thon', 'halibut', 'fletan', 'pollock', 'goberge', 'sardine', 'mackerel', 'maquereau', 'herring', 'hareng', 'anchovy', 'anchois', 'doré', 'dore', 'walleye', 'perch', 'perchaude']],
  ['shrimp', ['shrimp', 'crevette', 'prawn', 'scampi']],
  ['lobster', ['lobster', 'homard']],
  ['crab', ['crab', 'crabe']],
  ['oyster', ['oyster', 'huitre', 'mussel', 'moule', 'clam', 'palourde', 'scallop', 'petoncle']],
  ['squid', ['squid', 'calmar', 'calamari', 'octopus', 'pieuvre']],
  // Vegetables
  ['leafy_green', ['lettuce', 'laitue', 'spinach', 'epinard', 'kale', 'chou frise', 'cabbage', 'chou', 'bok choy', 'arugula', 'roquette', 'romaine', 'chard', 'bette', 'celery', 'celeri', 'leek', 'poireau', 'greens', 'mesclun', 'endive', 'brussels sprout', 'chou de bruxelles', 'asparagus', 'asperge', 'zucchini flower']],
  ['broccoli', ['broccoli', 'brocoli', 'cauliflower', 'chou fleur', 'chou-fleur', 'broccolini', 'rapini']],
  ['carrot', ['carrot', 'carotte', 'parsnip', 'panais', 'turnip', 'navet', 'rutabaga', 'radish', 'radis', 'beet', 'betterave']],
  ['potato', ['potato', 'pomme de terre', 'patate', 'tater', 'hash brown']],
  ['roasted_sweet_potato', ['sweet potato', 'patate douce', 'yam', 'igname']],
  ['onion', ['onion', 'oignon', 'shallot', 'echalote', 'scallion', 'green onion', 'oignon vert']],
  ['garlic', ['garlic', 'ail']],
  ['ginger_root', ['ginger', 'gingembre', 'turmeric', 'curcuma']],
  ['cucumber', ['cucumber', 'concombre', 'zucchini', 'courgette', 'pickle', 'cornichon']],
  ['eggplant', ['eggplant', 'aubergine']],
  ['bell_pepper', ['bell pepper', 'poivron', 'sweet pepper', 'peppers', 'red pepper', 'green pepper', 'yellow pepper']],
  ['hot_pepper', ['hot pepper', 'chili pepper', 'piment', 'jalapeno', 'habanero', 'chipotle', 'sriracha', 'hot sauce', 'sauce piquante']],
  ['tomato', ['tomato', 'tomate', 'tomatoes']],
  ['ear_of_corn', ['corn', 'mais en grain', 'epi de mais', 'cob']],
  ['brown_mushroom', ['mushroom', 'champignon', 'portobello', 'shiitake', 'pleurote']],
  ['avocado', ['avocado', 'avocat', 'guacamole']],
  ['olive', ['olive', 'tapenade']],
  ['pea_pod', ['pea', 'pois', 'green bean', 'haricot vert', 'snow pea', 'edamame']],
  ['beans', ['bean', 'haricot', 'feve', 'lentil', 'lentille', 'chickpea', 'pois chiche', 'hummus', 'houmous', 'tofu', 'legumineuse', 'legume sec']],
  ['herb', ['herb', 'fines herbes', 'herbe', 'basil', 'basilic', 'parsley', 'persil', 'cilantro', 'coriandre', 'mint', 'menthe', 'thyme', 'thym', 'dill', 'aneth', 'rosemary', 'romarin', 'sage', 'sauge', 'oregano', 'origan', 'chive', 'ciboulette', 'tarragon', 'estragon', 'bay leaf', 'laurier', 'pesto']],
  // Fruit
  ['red_apple', ['apple', 'pomme', 'applesauce', 'compote de pomme', 'compote']],
  ['green_apple', ['green apple', 'pomme verte', 'granny smith']],
  ['banana', ['banana', 'banane', 'plantain']],
  ['lemon', ['lemon', 'citron', 'lime', 'lime juice']],
  ['tangerine', ['orange', 'clementine', 'mandarin', 'mandarine', 'tangerine', 'grapefruit', 'pamplemousse']],
  ['grapes', ['grape', 'raisin']],
  ['strawberry', ['strawberry', 'fraise', 'raspberry', 'framboise', 'berry', 'petits fruits', 'cranberry', 'canneberge', 'blackberry', 'mure']],
  ['blueberries', ['blueberry', 'bleuet', 'myrtille', 'haskap', 'camerise']],
  ['cherries', ['cherry', 'cerise']],
  ['peach', ['peach', 'peche', 'nectarine', 'apricot', 'abricot', 'plum', 'prune']],
  ['pear', ['pear', 'poire']],
  ['pineapple', ['pineapple', 'ananas']],
  ['mango', ['mango', 'mangue', 'papaya', 'papaye']],
  ['melon', ['melon', 'cantaloupe', 'cantaloup', 'honeydew']],
  ['watermelon', ['watermelon', 'melon d eau', 'pasteque']],
  ['kiwi_fruit', ['kiwi']],
  ['coconut', ['coconut', 'coco', 'noix de coco']],
  ['chestnut', ['chestnut', 'chataigne', 'marron']],
  ['peanuts', ['peanut', 'arachide', 'cacahuete', 'peanut butter', 'beurre d arachide', 'beurre d’arachide', 'nut', 'noix', 'almond', 'amande', 'cashew', 'cajou', 'pistachio', 'pistache', 'pecan', 'hazelnut', 'noisette', 'walnut', 'trail mix', 'seed', 'graine']],
  // Bakery and grains
  ['bread', ['bread', 'pain', 'toast', 'loaf', 'miche', 'bun', 'roll', 'brioche', 'english muffin', 'muffin anglais']],
  ['baguette_bread', ['baguette', 'french bread', 'pain francais', 'ciabatta']],
  ['bagel', ['bagel']],
  ['croissant', ['croissant', 'chocolatine', 'pain au chocolat', 'danish', 'viennoiserie', 'pastry']],
  ['flatbread', ['tortilla', 'pita', 'naan', 'wrap', 'flatbread', 'pain plat', 'galette']],
  ['spaghetti', ['pasta', 'pate', 'pâtes', 'spaghetti', 'macaroni', 'penne', 'fusilli', 'lasagna', 'lasagne', 'linguine', 'fettuccine', 'rigatoni', 'tortellini', 'ravioli', 'gnocchi', 'orzo', 'mac and cheese', 'macaroni au fromage', 'carbonara', 'bolognese', 'bolognaise', 'alfredo']],
  ['cooked_rice', ['rice', 'riz', 'risotto']],
  ['sheaf_of_rice', ['flour', 'farine', 'oat', 'avoine', 'flocon', 'quinoa', 'barley', 'orge', 'couscous', 'bulgur', 'boulgour', 'cornmeal', 'semoule', 'wheat', 'ble', 'grain', 'millet', 'starch', 'fecule', 'breadcrumb', 'chapelure']],
  // Pantry
  ['salt', ['salt', 'sel', 'spice', 'epice', 'pepper', 'poivre', 'cinnamon', 'cannelle', 'paprika', 'cumin', 'nutmeg', 'muscade', 'baking soda', 'bicarbonate', 'baking powder', 'poudre a pate', 'seasoning', 'assaisonnement', 'bouillon cube']],
  ['honey_pot', ['honey', 'miel', 'maple syrup', 'sirop d erable', 'sirop d’erable', 'syrup', 'sirop', 'molasses', 'melasse']],
  ['jar', ['jam', 'confiture', 'jelly', 'gelee', 'marmalade', 'marmelade', 'mayonnaise', 'mayo', 'mustard', 'moutarde', 'ketchup', 'relish', 'sauce', 'salsa', 'dressing', 'vinaigrette', 'vinegar', 'vinaigre', 'oil', 'huile', 'nutella', 'tahini', 'soy sauce', 'sauce soya', 'spread', 'tartinade', 'sugar', 'sucre', 'cassonade', 'vanilla', 'vanille']],
  ['canned_food', ['can', 'canned', 'conserve', 'en conserve', 'broth', 'bouillon', 'stock', 'tomato paste', 'pate de tomate', 'coconut milk', 'lait de coco']],
  // Dishes and leftovers (also looked for first in recipe titles)
  ['egg', ['omelette', 'omelet', 'frittata', 'scrambled egg', 'oeufs brouilles', 'egg muffin']],
  ['pot_of_food', ['soup', 'soupe', 'potage', 'stew', 'ragout', 'chili', 'chowder', 'chaudree', 'goulash', 'casserole', 'mijote', 'braise', 'boeuf bourguignon', 'pot au feu', 'bean stew', 'cretons', 'feves au lard', 'baked beans']],
  ['curry_rice', ['curry', 'cari', 'dal', 'dhal', 'tikka', 'masala', 'butter chicken', 'poulet au beurre', 'korma', 'vindaloo', 'biryani']],
  ['steaming_bowl', ['noodle', 'nouille', 'ramen', 'pho', 'udon', 'soba', 'pad thai', 'lo mein', 'stir fry', 'sauté asiatique', 'bowl', 'bol', 'poke']],
  ['green_salad', ['salad', 'salade', 'coleslaw', 'taboule', 'tabbouleh']],
  ['pizza', ['pizza', 'calzone', 'flatbread pizza']],
  ['taco', ['taco', 'nacho', 'fajita', 'quesadilla', 'enchilada']],
  ['burrito', ['burrito']],
  ['hamburger', ['burger', 'hamburger', 'cheeseburger', 'slider', 'boulette', 'meatball', 'meatloaf', 'pain de viande']],
  ['sandwich', ['sandwich', 'sous marin', 'sub', 'panini', 'club', 'grilled cheese', 'croque']],
  ['stuffed_flatbread', ['shawarma', 'gyro', 'souvlaki', 'kebab', 'doner']],
  ['falafel', ['falafel']],
  ['tamale', ['tamale']],
  ['dumpling', ['dumpling', 'dumplings', 'pierogi', 'perogie', 'gyoza', 'wonton', 'egg roll', 'rouleau imperial', 'samosa', 'empanada']],
  ['sushi', ['sushi', 'maki', 'sashimi']],
  ['fondue', ['fondue', 'raclette']],
  ['pie', ['pie', 'tarte', 'tourtiere', 'pate chinois', 'pâté chinois', 'shepherd', 'quiche', 'pot pie', 'pate au poulet', 'pâté au poulet', 'pate a la viande', 'galette des rois']],
  ['french_fries', ['fries', 'frite', 'poutine', 'wedge']],
  ['fried_shrimp', ['tempura', 'fish and chips', 'fish n chips', 'nugget', 'croquette', 'pane']],
  ['pancakes', ['pancake', 'crepe', 'crêpe', 'blini']],
  ['waffle', ['waffle', 'gaufre']],
  ['takeout_box', ['takeout', 'take out', 'plat prepare', 'meal prep']],
  // Sweets and snacks
  ['cookie', ['cookie', 'biscuit', 'galette', 'brownie', 'carre']],
  ['chocolate_bar', ['chocolate', 'chocolat', 'cocoa', 'cacao']],
  ['candy', ['candy', 'bonbon', 'jujube', 'gummy', 'caramel', 'toffee', 'tire', 'sucre a la creme', 'fudge']],
  ['lollipop', ['lollipop', 'suçon', 'sucon']],
  ['popcorn', ['popcorn', 'pop corn', 'mais souffle', 'chips', 'croustille']],
  ['pretzel', ['pretzel', 'bretzel']],
  ['rice_cracker', ['cracker', 'craquelin', 'rice cake', 'galette de riz', 'melba']],
  ['ice_cream', ['ice cream', 'creme glacee', 'gelato', 'sorbet', 'sherbet', 'popsicle', 'sucette glacee', 'frozen dessert']],
  ['soft_ice_cream', ['frozen yogurt', 'frozen yogourt', 'frozen greek yogurt', 'froyo', 'yogourt glace', 'yogourt grec glace', 'yaourt glace', 'barre glacee', 'sundae', 'cornet']],
  ['birthday_cake', ['cake', 'gateau', 'cheesecake', 'buche', 'log']],
  ['shortcake', ['shortcake', 'strawberry shortcake', 'tiramisu', 'mousse', 'pouding chomeur']],
  ['cupcake', ['cupcake', 'muffin', 'petit gateau']],
  ['doughnut', ['doughnut', 'donut', 'beigne', 'timbit']],
  ['custard', ['custard', 'pudding', 'pouding', 'flan', 'creme caramel', 'creme brulee', 'jello', 'jell o']],
  // Drinks
  ['beverage_box', ['juice', 'jus', 'nectar', 'smoothie', 'lemonade', 'limonade', 'iced tea', 'the glace', 'plant milk', 'boisson vegetale', 'almond milk', 'lait d amande', 'oat milk', 'soy milk', 'lait de soya']],
  ['hot_beverage', ['coffee', 'cafe', 'espresso', 'latte', 'hot chocolate', 'chocolat chaud']],
  ['teacup_without_handle', ['tea', 'the vert', 'the noir', 'tisane', 'matcha', 'chai', 'infusion']],
  ['wine_glass', ['wine', 'vin', 'porto', 'port', 'sangria']],
  ['bottle_with_popping_cork', ['champagne', 'prosecco', 'sparkling wine', 'mousseux', 'cava']],
  ['beer_mug', ['beer', 'biere', 'ale', 'lager', 'stout', 'cider', 'cidre']],
  ['tumbler_glass', ['whisky', 'whiskey', 'rum', 'rhum', 'vodka', 'gin', 'liqueur', 'spirits', 'cognac', 'brandy']],
  ['cup_with_straw', ['soda', 'pop', 'boisson gazeuse', 'cola', 'ginger ale', 'sparkling water', 'eau petillante', 'water', 'eau', 'energy drink', 'sports drink']],
  ['bubble_tea', ['bubble tea', 'the aux perles']],
  ['ice', ['ice cube', 'glacon', 'ice bag', 'sac de glace']],
]

/** Pictures of a dish: looked for first in a recipe's title, so "chicken soup" is soup. */
const DISHES = new Set([
  'pot_of_food', 'curry_rice', 'steaming_bowl', 'green_salad', 'pizza', 'taco', 'burrito', 'hamburger', 'sandwich',
  'stuffed_flatbread', 'falafel', 'tamale', 'dumpling', 'sushi', 'fondue', 'pie', 'french_fries', 'fried_shrimp',
  'pancakes', 'waffle', 'spaghetti', 'cooked_rice', 'bowl_with_spoon', 'cookie', 'birthday_cake', 'shortcake',
  'cupcake', 'doughnut', 'custard', 'ice_cream', 'soft_ice_cream', 'hot_dog',
])
const DISH_WORDS = ['omelette', 'omelet', 'frittata', 'scrambled egg', 'oeufs brouilles', 'egg muffin']

/** The picture of each category when no word matches. */
const BY_CATEGORY: Record<Category, string> = {
  produce: 'leafy_green',
  fruit: 'red_apple',
  dairy: 'glass_of_milk',
  eggs: 'egg',
  meat: 'cut_of_meat',
  seafood: 'fish',
  bakery: 'bread',
  grains: 'sheaf_of_rice',
  canned: 'canned_food',
  condiments: 'jar',
  snacks: 'popcorn',
  beverages: 'beverage_box',
  frozen: 'ice',
  leftovers: 'takeout_box',
  other: 'fork_and_knife_with_plate',
}

// no-inline: each picture stays its own file (cached once), never base64 in the app's script.
const PICTURES = import.meta.glob<string>('../assets/food3d/*.webp', { eager: true, query: '?url&no-inline', import: 'default' })

/** Accents, case, apostrophes and hyphens ignored. */
const fold = (s: string) =>
  s
    .normalize('NFC')
    .replace(/(p[âa]t)é/gi, '$1ee')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/œ/g, 'oe')
    .replace(/[’'\-_]/g, ' ')
    .replace(/[^\p{L}\p{N} ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()

// Each word once, folded, as a whole-word pattern that allows a plural s or x.
const PATTERNS: { picture: string; length: number; dish: boolean; re: RegExp }[] = RULES.flatMap(([picture, words]) =>
  [...new Set(words.map(fold))].map((w) => ({
    picture,
    length: w.length,
    dish: DISHES.has(picture) || DISH_WORDS.map(fold).includes(w),
    // Each word may take a plural: “pommes de terre” is “pomme de terre”.
    re: new RegExp(`(?:^| )${w.split(' ').map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(?:s|x|es)? ')}(?:s|x|es)?(?= |$)`),
  })),
)

/** The picture key for a food (or a recipe title), or null when no word matches. */
export function pictureFor(...texts: (string | null | undefined)[]): string | null {
  return longest(PATTERNS, texts)
}

function longest(patterns: typeof PATTERNS, texts: (string | null | undefined)[]): string | null {
  // The English key first: on a tie, its word wins over the name's.
  let best: { picture: string; length: number } | null = null
  for (const text of texts) {
    const t = fold(markPate(text ?? ''))
    if (!t) continue
    for (const p of patterns) if (p.length > (best?.length ?? 0) && p.re.test(t)) best = p
  }
  return best?.picture ?? null
}

const DISH_PATTERNS = PATTERNS.filter((p) => p.dish)

/** A recipe's picture: the dish its title names, else its main food, else a plate. */
export function recipePictureUrl(title: string, ingredients: string[] = []): string {
  return pictureUrl(longest(DISH_PATTERNS, [title]) ?? longest(PATTERNS, [title]) ?? longest(PATTERNS, ingredients.slice(0, 1)) ?? 'fork_and_knife_with_plate')
}

export function pictureUrl(picture: string): string {
  return PICTURES[`../assets/food3d/${picture}.webp`] ?? PICTURES['../assets/food3d/fork_and_knife_with_plate.webp']
}

/** The picture for a food: its own when a word matches, else its category's. */
export function foodPictureUrl(food: { category: Category; name?: string | null; canonicalName?: string | null }): string {
  return pictureUrl(pictureFor(food.canonicalName, food.name) ?? BY_CATEGORY[food.category] ?? BY_CATEGORY.other)
}

/** Every picture key the rules use (checked against the pictures made, in tests). */
export const PICTURE_KEYS = [...new Set([...RULES.map(([p]) => p), ...Object.values(BY_CATEGORY)])]

/** A shopping line has no category: when its name has no picture, it shows its store aisle's. */
const AISLE_CATEGORY: Record<Aisle, Category> = {
  produce: 'produce',
  dairy: 'dairy',
  meat: 'meat',
  bakery: 'bakery',
  pantry: 'condiments',
  frozen: 'frozen',
  beverages: 'beverages',
  household: 'other',
  other: 'other',
}

/** The picture of a food known only by its name (shopping list, regulars, Price Check). */
export function shoppingPictureUrl(name: string): string {
  return foodPictureUrl({ name, category: AISLE_CATEGORY[aisleOf(name)] })
}
