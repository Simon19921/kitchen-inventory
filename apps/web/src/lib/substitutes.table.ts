// What can stand in for an ingredient (owner request 2026-12-23). Food names and notes are data,
// not interface text, in English and Québec French. `ratio` multiplies the recipe's amount;
// without one, the note says how much (or the AI works it out).

type Text = { en: string; fr: string }
/** `spoons`: only in place of a few spoonfuls (a thickener), never of a cake's flour. */
export type Swap = Text & { ratio?: number; note?: Text; only?: 'baking' | 'spoons' }
/** `names`: what the ingredient may be called (English and French), without "fresh", "diced"… */
export type SwapEntry = { names: string[]; only?: 'baking'; options: Swap[] }

const o = (en: string, fr: string, ratio?: number, more: Partial<Swap> = {}): Swap => ({ en, fr, ...(ratio === undefined ? {} : { ratio }), ...more })
const note = (en: string, fr: string) => ({ note: { en, fr } })
const e = (names: string, options: Swap[], only?: 'baking'): SwapEntry => ({ names: names.split('|'), options, ...(only ? { only } : {}) })
/** Each of the foods can replace the others, same amount. */
const each = (foods: [names: string, en: string, fr: string][], more: Partial<Swap> = {}): SwapEntry[] =>
  foods.map(([names, en]) => e(names, foods.filter((f) => f[1] !== en).map((f) => o(f[1], f[2], 1, more))))

/** Dry kidney beans cooked for as long as lentils make people sick: the note is a safety one. */
export const COOKED_BEANS: Text = { en: 'Canned or already cooked.', fr: 'En conserve ou déjà cuits.' }

const WITH_ACID = note('With a little lemon juice or vinegar.', 'Avec un peu de jus de citron ou de vinaigre.')
const LESS_LIQUID = note('Use a little less liquid.', 'Mettez un peu moins de liquide.')
const NO_WHIP = note('Doesn’t whip.', 'Ne se fouette pas.')
const DENSER = note('Denser result; half and half works better.', 'Résultat plus dense\u00a0; moitié-moitié fonctionne mieux.')

const BUTTER = o('butter', 'beurre', 1)
const EVAPORATED = o('evaporated milk', 'lait évaporé', 1)
const COCONUT = o('coconut milk', 'lait de coco', 1)
const VEG_OIL = o('vegetable oil', 'huile végétale', 3 / 4)
const OLIVE_OIL = o('olive oil', 'huile d’olive', 3 / 4)
const SUGAR = o('sugar', 'sucre', 1)
const BROWN_SUGAR = o('brown sugar', 'cassonade', 1)
const HONEY = o('honey', 'miel', 1)
const MAPLE = o('maple syrup', 'sirop d’érable', 1)
const CHICKEN_SWAPS = [o('turkey', 'dindon', 1), o('pork tenderloin', 'filet de porc', 1), o('firm tofu', 'tofu ferme', 1)]
const LENTILS = o('lentils', 'lentilles', 1, note('Cooked or canned.', 'Cuites ou en conserve.'))
const CRUMBLED_TOFU = o('crumbled firm tofu', 'tofu ferme émietté', 1)
const GROUND: [en: string, fr: string][] = [['ground beef', 'bœuf haché'], ['ground pork', 'porc haché'], ['ground turkey', 'dindon haché'], ['ground chicken', 'poulet haché'], ['ground veal', 'veau haché']]
const ground = (names: string, self: string) =>
  e(names, [...GROUND.filter(([en]) => en !== self && (self === 'ground beef' ? en !== 'ground veal' : true)).map(([en, fr]) => o(en, fr, 1)), LENTILS, CRUMBLED_TOFU])

/** Fresh herbs and their dried form: a third as much dried, three times as much fresh. */
const HERBS: [en: string, fr: string, frDried: string][] = [
  ['parsley', 'persil', 'persil séché'],
  ['cilantro', 'coriandre', 'coriandre séchée'],
  ['basil', 'basilic', 'basilic séché'],
  ['thyme', 'thym', 'thym séché'],
  ['rosemary', 'romarin', 'romarin séché'],
  ['oregano', 'origan', 'origan séché'],
  ['dill', 'aneth', 'aneth séché'],
]
const PARSLEY = o('parsley', 'persil', 1)
const CILANTRO = o('cilantro', 'coriandre', 1)
const herbs = HERBS.flatMap(([en, fr, frDried]) => [
  e(`${en}|${fr}`, en === 'cilantro' ? [PARSLEY] : [o(`dried ${en}`, frDried, 1 / 3), ...(en === 'parsley' ? [CILANTRO] : [])]),
  e(`dried ${en}|${en} dried|${fr} séché|${fr} séchée`, [o(en, fr, 3)]),
])

export const SWAPS: SwapEntry[] = [
  e('butter|beurre', [o('margarine', 'margarine', 1), VEG_OIL, OLIVE_OIL, o('coconut oil', 'huile de coco', 1)]),
  e('margarine', [BUTTER, VEG_OIL, OLIVE_OIL]),
  e('milk|lait', [
    o('lactose-free milk', 'lait sans lactose', 1),
    o('fortified soy drink', 'boisson de soya enrichie', 1),
    o('oat drink', 'boisson d’avoine', 1),
    o('evaporated milk', 'lait évaporé', 1 / 2, note('Add as much water.', 'Ajoutez autant d’eau.')),
  ]),
  e('buttermilk|babeurre|lait de beurre', [
    o('milk', 'lait', 1, note('Add 15 mL (1 tbsp) of lemon juice or vinegar per 250 mL and wait 5 minutes.', 'Ajoutez 15 ml (1 c. à soupe) de jus de citron ou de vinaigre par 250 ml et attendez 5 minutes.')),
    o('plain yogurt', 'yogourt nature', 1, note('Thin it with a little milk.', 'Éclaircissez-le avec un peu de lait.')),
  ]),
  e('heavy cream|whipping cream|35 cream|cream 35|35 cooking cream|35 whipping cream|heavy whipping cream|crème 35|crème à fouetter|crème 35 à cuisson|crème 35 cuisson|crème à cuisson 35', [
    o('evaporated milk', 'lait évaporé', 1, NO_WHIP),
    COCONUT,
    o('15% cream', 'crème 15\u00a0%', 1, NO_WHIP),
  ]),
  e('15 cream|cream 15|15 cooking cream|cooking cream|half and half|half and half cream|crème 15|crème à cuisson|crème 15 à cuisson|crème champêtre', [
    EVAPORATED,
    COCONUT,
    o('milk', 'lait', 1, note('Thinner sauce.', 'Sauce plus claire.')),
  ]),
  e('cream|crème', [EVAPORATED, COCONUT]),
  e('sour cream|crème sure', [o('plain Greek yogurt', 'yogourt grec nature', 1, note('Add it off the heat.', 'Ajoutez-le hors du feu.'))]),
  e('yogurt|yogourt|plain yogurt|yogourt nature|greek yogurt|yogourt grec|plain greek yogurt|yogourt grec nature', [
    o('sour cream', 'crème sure', 1),
    o('buttermilk', 'babeurre', 1, { only: 'baking' }),
  ]),
  e('cream cheese|fromage à la crème', [o('ricotta', 'ricotta', 1, note('Softer.', 'Plus mou.')), o('mascarpone', 'mascarpone', 1)]),
  e('ricotta|ricotta cheese|fromage ricotta', [o('cottage cheese', 'fromage cottage', 1)]),
  e('cottage cheese|fromage cottage', [o('ricotta', 'ricotta', 1)]),
  e('parmesan|parmesan cheese|fromage parmesan', [o('romano', 'romano', 1), o('grana padano', 'grana padano', 1), o('aged cheddar', 'cheddar vieilli', 1)]),
  e('mozzarella|mozzarella cheese|fromage mozzarella', [o('provolone', 'provolone', 1), o('cheddar', 'cheddar', 1)]),
  e('cheddar|cheddar cheese|fromage cheddar', [o('gouda', 'gouda', 1), o('mozzarella', 'mozzarella', 1, note('Milder.', 'Plus doux.')), o('swiss cheese', 'fromage suisse', 1)]),
  e('feta|feta cheese|fromage feta', [o('goat cheese', 'fromage de chèvre', 1)]),
  ...each([['gruyere|gruyere cheese|fromage gruyère', 'gruyere', 'gruyère'], ['swiss|swiss cheese|fromage suisse|suisse', 'swiss cheese', 'fromage suisse'], ['emmental|emmental cheese|fromage emmental', 'emmental', 'emmental']]),
  e(
    'egg|oeuf',
    [
      o('ground flaxseed and water', 'graines de lin moulues et eau', undefined, note('Per egg: 15 mL (1 tbsp) of flaxseed and 45 mL (3 tbsp) of water.', 'Par œuf\u00a0: 15 ml (1 c. à soupe) de lin et 45 ml (3 c. à soupe) d’eau.')),
      o('unsweetened applesauce', 'compote de pommes non sucrée', undefined, note('Per egg: 60 mL (¼ cup).', 'Par œuf\u00a0: 60 ml (¼ tasse).')),
    ],
    'baking',
  ),
  e('flour|all purpose flour|farine|farine tout usage', [
    o('whole wheat flour', 'farine de blé entier', 1, { only: 'baking', ...DENSER }),
    o('cornstarch', 'fécule de maïs', 1 / 2, { only: 'spoons', ...note('To thicken.', 'Pour épaissir.') }),
  ]),
  e('cornstarch|corn starch|fécule de maïs', [o('flour', 'farine', 2, { only: 'spoons', ...note('To thicken; cook 2 minutes longer.', 'Pour épaissir\u00a0; cuire 2 minutes de plus.') })]),
  e('sugar|white sugar|granulated sugar|sucre|sucre blanc|sucre granulé', [BROWN_SUGAR, o('maple syrup', 'sirop d’érable', 3 / 4, LESS_LIQUID), o('honey', 'miel', 3 / 4, LESS_LIQUID)]),
  e('brown sugar|cassonade', [SUGAR, o('maple syrup', 'sirop d’érable', 3 / 4, LESS_LIQUID)]),
  e('maple syrup|sirop d’érable', [HONEY, BROWN_SUGAR]),
  e('honey|miel', [MAPLE]),
  e('breadcrumbs|bread crumbs|panko|panko breadcrumbs|chapelure|chapelure panko', [o('rolled oats', 'flocons d’avoine', 1), o('crushed crackers', 'craquelins émiettés', 1), o('crushed corn flakes', 'flocons de maïs émiettés', 1)]),
  e('baking powder|poudre à pâte|levure chimique', [
    o('baking soda and cream of tartar', 'bicarbonate de soude et crème de tartre', undefined, note('For 5 mL (1 tsp): 1 mL (¼ tsp) of soda and 2 mL (½ tsp) of cream of tartar.', 'Pour 5 ml (1 c. à thé)\u00a0: 1 ml (¼ c. à thé) de bicarbonate et 2 ml (½ c. à thé) de crème de tartre.')),
  ]),
  e('rice|basmati rice|jasmine rice|long grain rice|long grain white rice|white rice|brown rice|riz|riz basmati|riz jasmin|riz au jasmin|riz à grain long|riz blanc|riz brun|riz blanc à grain long', [
    o('quinoa', 'quinoa', 1),
    o('couscous', 'couscous', 1),
    o('pearl barley', 'orge perlé', 1, note('Cooks longer.', 'Cuit plus longtemps.')),
  ]),
  e('quinoa', [o('rice', 'riz', 1), o('couscous', 'couscous', 1)]),
  e('couscous', [o('quinoa', 'quinoa', 1), o('rice', 'riz', 1)]),
  e('onion|yellow onion|red onion|white onion|oignon|oignon jaune|oignon rouge|oignon blanc', [
    o('shallots', 'échalotes françaises'),
    o('leek', 'poireau'),
    o('green onions', 'oignons verts'),
    o('onion powder', 'poudre d’oignon', undefined, note('15 mL (1 tbsp) per onion.', '15 ml (1 c. à soupe) par oignon.')),
  ]),
  e('leek|poireau', [o('onion', 'oignon')]),
  e('shallot|french shallot|échalote|échalote française', [o('onion', 'oignon')]),
  e('garlic|garlic clove|clove of garlic|clove garlic|ail|gousse d’ail|gousses d’ail', [o('garlic powder', 'poudre d’ail', undefined, note('0.5 mL (⅛ tsp) per clove.', '0,5 ml (⅛ c. à thé) par gousse.'))]),
  e('ginger|ginger root|gingembre|racine de gingembre', [o('ground ginger', 'gingembre moulu', undefined, note('1 mL (¼ tsp) for 15 mL (1 tbsp) of fresh ginger.', '1 ml (¼ c. à thé) pour 15 ml (1 c. à soupe) de gingembre frais.'))]),
  e('lemon juice|jus de citron', [o('lime juice', 'jus de lime', 1), o('white vinegar', 'vinaigre blanc', 1 / 2, note('Not for canning.', 'Pas pour les conserves.'))]),
  e('lime juice|jus de lime', [o('lemon juice', 'jus de citron', 1)]),
  e('lemon|citron', [o('lime', 'lime', 1)]),
  e('lime', [o('lemon', 'citron', 1)]),
  e('white wine|dry white wine|vin blanc|vin blanc sec', [o('chicken or vegetable broth', 'bouillon de poulet ou de légumes', 1, WITH_ACID)]),
  e('red wine|dry red wine|vin rouge|vin rouge sec', [o('beef broth', 'bouillon de bœuf', 1, WITH_ACID)]),
  ...[
    ['white wine vinegar|vinaigre de vin blanc', 'white wine vinegar'],
    ['cider vinegar|apple cider vinegar|vinaigre de cidre|vinaigre de cidre de pomme', 'cider vinegar'],
    ['rice vinegar|vinaigre de riz', 'rice vinegar'],
  ].map(([names, self]) =>
    e(names, [
      ...[o('white wine vinegar', 'vinaigre de vin blanc', 1), o('cider vinegar', 'vinaigre de cidre', 1), o('rice vinegar', 'vinaigre de riz', 1)].filter((x) => x.en !== self),
      o('lemon juice', 'jus de citron', 1),
    ]),
  ),
  e('balsamic|balsamic vinegar|vinaigre balsamique', [o('red wine vinegar', 'vinaigre de vin rouge', 1, note('With a pinch of sugar.', 'Avec une pincée de sucre.'))]),
  e('soy sauce|sauce soya|sauce soja', [o('tamari', 'tamari', 1), o('Worcestershire sauce', 'sauce Worcestershire', 1 / 2, note('Taste, then add more.', 'Goûtez, puis ajoutez-en.'))]),
  e('tomato sauce|sauce tomate|sauce aux tomates', [
    o('crushed tomatoes', 'tomates broyées', 1),
    o('diced tomatoes', 'tomates en dés', 1),
    o('tomato paste', 'pâte de tomate', 1 / 2, note('Add as much water.', 'Ajoutez autant d’eau.')),
  ]),
  ...[
    ['crushed tomatoes|tomates broyées', 'crushed tomatoes'],
    ['diced tomatoes|tomates en dés', 'diced tomatoes'],
    ['canned tomatoes|tomatoes canned|tomates en conserve', 'canned tomatoes'],
  ].map(([names, self]) =>
    e(names, [
      ...[o('crushed tomatoes', 'tomates broyées', 1), o('diced tomatoes', 'tomates en dés', 1), o('canned tomatoes', 'tomates en conserve', 1)].filter((x) => x.en !== self),
      o('tomato sauce', 'sauce tomate', 1),
    ]),
  ),
  e('tomato paste|pâte de tomate|pâte de tomates', [
    o('tomato sauce', 'sauce tomate', 3, note('Simmer longer, with less liquid.', 'Mijotez plus longtemps, avec moins de liquide.')),
    o('ketchup', 'ketchup', 1, note('Sweeter.', 'Plus sucré.')),
  ]),
  ...[
    ['chicken broth|chicken stock|bouillon de poulet', 'chicken broth'],
    ['beef broth|beef stock|bouillon de boeuf', 'beef broth'],
    ['vegetable broth|vegetable stock|bouillon de légumes', 'vegetable broth'],
  ].map(([names, self]) =>
    e(names, [
      ...[o('chicken broth', 'bouillon de poulet', 1), o('beef broth', 'bouillon de bœuf', 1), o('vegetable broth', 'bouillon de légumes', 1)].filter((x) => x.en !== self),
      o('bouillon cube and water', 'cube de bouillon et eau', 1),
    ]),
  ),
  ...each([
    ['chickpeas|chickpea|pois chiches', 'chickpeas', 'pois chiches'],
    ['black beans|haricots noirs', 'black beans', 'haricots noirs'],
    ['kidney beans|red kidney beans|haricots rouges', 'kidney beans', 'haricots rouges'],
    ['white beans|haricots blancs', 'white beans', 'haricots blancs'],
    ['lentils|lentilles', 'lentils', 'lentilles'],
  ], { note: COOKED_BEANS }),
  ground('ground beef|minced beef|boeuf haché', 'ground beef'),
  ground('ground pork|porc haché', 'ground pork'),
  ground('ground turkey|dindon haché|dinde hachée', 'ground turkey'),
  ground('ground chicken|poulet haché', 'ground chicken'),
  ground('ground veal|veau haché', 'ground veal'),
  e('chicken|poulet', CHICKEN_SWAPS),
  e('chicken breast|poitrine de poulet|poitrines de poulet', [o('chicken thighs', 'hauts de cuisse de poulet', 1), ...CHICKEN_SWAPS]),
  e('chicken thigh|cuisse de poulet|cuisses de poulet|haut de cuisse de poulet|hauts de cuisse de poulet', [o('chicken breasts', 'poitrines de poulet', 1), ...CHICKEN_SWAPS]),
  e('bacon', [o('pancetta', 'pancetta', 1), o('smoked ham', 'jambon fumé', 1)]),
  e('salmon|saumon', [o('trout', 'truite', 1)]),
  e('trout|truite', [o('salmon', 'saumon', 1)]),
  ...each([['cod|morue', 'cod', 'morue'], ['haddock|aiglefin', 'haddock', 'aiglefin'], ['tilapia', 'tilapia', 'tilapia'], ['sole', 'sole', 'sole']]),
  e('shrimp|crevettes', [o('scallops', 'pétoncles', 1)]),
  e('potato|pomme de terre|patate', [o('sweet potato', 'patate douce', 1)]),
  e('sweet potato|patate douce', [o('potato', 'pomme de terre', 1), o('squash', 'courge', 1)]),
  e('zucchini|courgette', [o('eggplant', 'aubergine', 1), o('bell pepper', 'poivron', 1)]),
  e('spinach|épinards', [o('kale', 'chou frisé (kale)', 1, note('Cooks longer.', 'Cuit plus longtemps.')), o('Swiss chard', 'bette à carde', 1)]),
  e('kale|chou kale|chou frisé', [o('spinach', 'épinards', 1), o('Swiss chard', 'bette à carde', 1)]),
  e('broccoli|brocoli', [o('cauliflower', 'chou-fleur', 1)]),
  e('cauliflower|chou-fleur', [o('broccoli', 'brocoli', 1)]),
  e('carrot|carotte', [o('parsnip', 'panais', 1)]),
  e('celery|céleri', [o('fennel', 'fenouil', 1)]),
  ...herbs,
  e('dijon mustard|moutarde de dijon|moutarde dijon', [o('yellow mustard', 'moutarde jaune', 1)]),
  e('yellow mustard|moutarde jaune', [o('Dijon mustard', 'moutarde de Dijon', 1)]),
  e('mayonnaise', [o('plain Greek yogurt', 'yogourt grec nature', 1)]),
  e('peanut butter|beurre d’arachide|beurre d’arachides|beurre d’arachide crémeux', [o('almond butter', 'beurre d’amande', 1), o('soy butter', 'beurre de soya', 1)]),
  e('tortilla|flour tortilla|corn tortilla|tortillas de blé|tortillas de maïs', [o('pitas', 'pains pitas', 1)]),
  ...each([['walnuts|walnut|noix|noix de grenoble', 'walnuts', 'noix de Grenoble'], ['pecans|pecan|pacanes', 'pecans', 'pacanes'], ['almonds|almond|amandes', 'almonds', 'amandes']]),
]
