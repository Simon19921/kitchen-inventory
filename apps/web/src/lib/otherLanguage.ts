import { normalizeFoodName } from './shelfLife'

/** Everyday foods, French | English, for a food typed by hand in the other language: it has no
 *  English name from the AI. Exact pairs only, since the shelf-life table puts different foods
 *  together (peach and pear). Left out: words that are another food in the other language
 *  ("raisins", "prunes") and plain "pepper" (poivre or poivron). Both forms of an English name when
 *  comparing names doesn't see one in the other ("cherry", "cherries"). */
const PAIRS = `
lait|milk, beurre|butter, babeurre|buttermilk, fromage|cheese, fromage à la crème|cream cheese, crème|cream, crème sure|sour cream,
crème à fouetter|whipping cream, crème glacée|ice cream, yogourt|yogurt, yogourt grec|greek yogurt, œufs|eggs,
lait de soya|soy milk, lait d’amande|almond milk, lait d’avoine|oat milk, lait de coco|coconut milk,
bœuf|beef, bœuf haché|ground beef, steak haché|ground beef, porc|pork, porc haché|ground pork, côtelettes de porc|pork chops,
veau|veal, agneau|lamb, jambon|ham, saucisses|sausages, poulet|chicken, poulet haché|ground chicken, poitrines de poulet|chicken breasts,
cuisses de poulet|chicken thighs, ailes de poulet|chicken wings, dinde|turkey, dindon|turkey, dinde hachée|ground turkey, canard|duck,
poisson|fish, saumon|salmon, saumon fumé|smoked salmon, truite|trout, morue|cod, thon|tuna, crevettes|shrimp, pétoncles|scallops, homard|lobster,
pain|bread, craquelins|crackers, biscuits|cookies, gâteau|cake, gaufres|waffles, crêpes|pancakes,
pommes|apples, poires|pears, pêches|peaches, pêches|peach, bananes|bananas, fraises|strawberries, fraises|strawberry, framboises|raspberries, framboises|raspberry, bleuets|blueberries, bleuets|blueberry,
mûres|blackberries, mûres|blackberry, cerises|cherries, cerises|cherry, canneberges|cranberries, canneberges|cranberry, citrons|lemons, pamplemousse|grapefruit, mangues|mangoes, ananas|pineapple,
melon d’eau|watermelon, avocats|avocados,
carottes|carrots, patates|potatoes, pommes de terre|potatoes, patates douces|sweet potatoes, oignons|onions, oignons verts|green onions,
échalotes|shallots, ail|garlic, gingembre|ginger, tomates|tomatoes, tomates cerises|cherry tomatoes, concombre|cucumber, laitue|lettuce,
épinards|spinach, chou|cabbage, chou-fleur|cauliflower, brocoli|broccoli, céleri|celery, poireaux|leeks, champignons|mushrooms,
poivrons|bell peppers, courgettes|zucchini, courge|squash, citrouille|pumpkin, aubergine|eggplant, asperges|asparagus, betteraves|beets,
navet|turnip, radis|radishes, radis|radish, maïs|corn, haricots verts|green beans, pois|peas, persil|parsley, coriandre|cilantro, basilic|basil, menthe|mint,
riz|rice, pâtes|pasta, nouilles|noodles, gruau|oatmeal, céréales|cereal, lentilles|lentils, pois chiches|chickpeas, noix|nuts,
noix de Grenoble|walnuts, amandes|almonds, arachides|peanuts, pacanes|pecans, noix de cajou|cashews,
farine|flour, sucre|sugar, cassonade|brown sugar, sucre à glacer|icing sugar, sel|salt, poivre|black pepper, levure|yeast,
fécule de maïs|cornstarch, cannelle|cinnamon, chocolat|chocolate, miel|honey, sirop d’érable|maple syrup, confiture|jam,
beurre d’arachide|peanut butter, huile|oil, huile d’olive|olive oil, vinaigre|vinegar, moutarde|mustard, cornichons|pickles,
sauce soya|soy sauce, sauce tomate|tomato sauce, soupe|soup, bouillon de poulet|chicken broth, bouillon de bœuf|beef broth,
croustilles|chips, maïs soufflé|popcorn, café|coffee, thé|tea, jus|juice, jus d’orange|orange juice, jus de pomme|apple juice, eau|water, bière|beer, vin|wine
`

let index: Map<string, string[]> | null = null

/** The same food in the other language: "Lait" gives "milk", "Turkey" gives "dinde" and "dindon". */
export function inOtherLanguage(name: string): readonly string[] {
  if (!index) {
    index = new Map()
    for (const pair of PAIRS.split(',')) {
      const [french, english] = pair.trim().split('|')
      for (const [from, to] of [[french, english], [english, french]]) {
        const key = normalizeFoodName(from)
        index.set(key, [...(index.get(key) ?? []), to])
      }
    }
  }
  return index.get(normalizeFoodName(name)) ?? []
}
