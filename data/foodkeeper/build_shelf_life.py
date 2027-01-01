#!/usr/bin/env python3
"""Builds the app's shelf-life table (apps/web/src/lib/shelfLife.data.json).

Sources (see docs/DECISIONS.md, "M4"):
- USDA FoodKeeper (foodkeeper-en.json in this folder, public domain): the times for each food.
- Health Canada, "Safe food storage" and "Storing leftovers": wins for raw meat, poultry, fish,
  shellfish and leftovers (HC below). canada.ca does not answer from the build environment, so
  the values were taken from search-result summaries of those pages on 2026-12-18.
- Québec's Thermoguide+ (MAPAQ, mapaq.gouv.qc.ca, read 2026-12-23): the time once opened of cream,
  sour cream, tofu and plant drinks (QC_OPENED below), which the two others don't give, and of
  yogurt and kefir (owner's choice).

For each food and place the shortest time of the range is used (a warning a little early is
better than a late one). FoodKeeper's "from date of purchase" times come first, then plain
times, then "after opening" (jars and bottles kept in the fridge are usually open).
Times that are a rule rather than a number ("package use-by date", "when ripe") or "not
recommended" are left out: the app then uses the category default for that place.

Ready-to-eat food from the fridge (READY_TO_EAT below) is the exception: the app counts from the
day it was added and can't know whether the package is open, so it takes the safer time, once
opened.

Each food also gets `opened`: the days it keeps once opened, per place, from the "after opening"
times, Health Canada's (HC_OPENED) and Québec's (QC_OPENED), only where that is shorter than the place's normal time. The app counts it from the date
the person says it was opened.

`unopened`: for food whose fridge time above is already the time once opened (hummus, deli meat,
plant drinks), how long the closed package keeps. Opened later than the day it was added, the time
once opened counts from that day, but never past this.

Run: python3 data/foodkeeper/build_shelf_life.py   (no dependencies)
"""
import hashlib
import json
import pathlib
import re
import unicodedata

HERE = pathlib.Path(__file__).parent
SRC = HERE / 'foodkeeper-en.json'
OUT = HERE.parent.parent / 'apps/web/src/lib/shelfLife.data.json'
# The same table for the thaw alert: the functions can't import from the app.
COPY = HERE.parent.parent / 'supabase/functions/_shared/push/shelfLife.data.json'

UNIT_DAYS = {'Days': 1, 'Weeks': 7, 'Months': 30, 'Years': 365, 'Year': 365, 'Hours': 0}
FIELDS = {
    'fridge': ['DOP_Refrigerate', 'Refrigerate', 'Refrigerate_After_Opening'],
    'freezer': ['DOP_Freeze', 'Freeze'],
    'pantry': ['DOP_Pantry', 'Pantry', 'Pantry_After_Opening'],
}
NEVER = 'never'

# The "after opening" fields, per place.
OPENED = {'fridge': 'Refrigerate_After_Opening', 'pantry': 'Pantry_After_Opening'}

# Clear mistakes in FoodKeeper, by ID.
CORRECTIONS = {
    # Pastries: "14 Months" in the fridge after opening; 14 days is meant.
    204: {'Refrigerate_After_Opening_Min': 14.0, 'Refrigerate_After_Opening_Max': 14.0,
          'Refrigerate_After_Opening_Metric': 'Days'},
}

# App categories (supabase migration inventory_items.category) → days per place when the food
# is not in the table. Set for this app from typical FoodKeeper and Health Canada values.
CATEGORY_DEFAULTS = {
    'produce': {'fridge': 7, 'freezer': 240, 'pantry': 5},
    'fruit': {'fridge': 7, 'freezer': 240, 'pantry': 5},
    'dairy': {'fridge': 7, 'freezer': 60, 'pantry': 1},
    'eggs': {'fridge': 21, 'freezer': 365, 'pantry': 1},
    'meat': {'fridge': 2, 'freezer': 120, 'pantry': 1},
    'seafood': {'fridge': 2, 'freezer': 90, 'pantry': 1},
    'bakery': {'fridge': 7, 'freezer': 90, 'pantry': 5},
    'grains': {'fridge': 180, 'freezer': 365, 'pantry': 365},
    'canned': {'fridge': 4, 'freezer': 60, 'pantry': 730},
    'condiments': {'fridge': 90, 'freezer': 180, 'pantry': 365},
    'snacks': {'fridge': 60, 'freezer': 180, 'pantry': 90},
    'beverages': {'fridge': 10, 'freezer': 180, 'pantry': 365},
    'frozen': {'fridge': 3, 'freezer': 180, 'pantry': 1},
    # A week in the fridge: owner decision 2026-12-20 (food-safety advice says 3 to 4 days).
    'leftovers': {'fridge': 7, 'freezer': 60, 'pantry': 1},
    'other': {'fridge': 7, 'freezer': 90, 'pantry': 180},
}

# Health Canada values (fridge 4 °C, freezer -18 °C), shortest of each range.
HC = {
    'ground': {'fridge': 1, 'freezer': 60},
    'poultry_whole': {'fridge': 2, 'freezer': 365},
    'poultry_pieces': {'fridge': 2, 'freezer': 180},
    'fish_lean': {'fridge': 3, 'freezer': 180},
    'fish_fatty': {'fridge': 3, 'freezer': 60},
    'shellfish': {'fridge': 1, 'freezer': 60},
    'leftover_meat': {'fridge': 3, 'freezer': 60},
    'leftover_poultry_fish': {'fridge': 3, 'freezer': 120},
    'soup': {'fridge': 2, 'freezer': 120},
}

# Refrigerated ready-to-eat foods whose unopened time is far too long for an open package
# (dips, deli meat, smoked fish, pesto and similar; opened dairy is not in this list). FoodKeeper
# ID → fridge days. None: FoodKeeper's own "after opening" time. A number: Health Canada's, where
# FoodKeeper has none (canada.ca pages read 2026-12-22).
READY_TO_EAT = {
    98: None,   # hot dogs
    147: None,  # caviar
    181: None,  # hummus
    192: None,  # deli meat
    354: None,  # pesto
    # "Guidance Document on Ready-to-Eat Smoked Fish": at most 14 days from packaging.
    167: 14,    # smoked fish
    # "Safe food storage", opened lunch meat: 3 to 5 days.
    665: 3,     # pastrami
}


# Days in the fridge once opened, from Health Canada's "Safe food storage" chart (canada.ca, page
# dated 2024-04-11, read 2026-12-22), by first name: the more careful time where FoodKeeper has one.
HC_OPENED = {
    'milk': 3,
    'lactose free milk': 3,
    'cottage cheese': 3,
    'butter': 21,
}


# Days in the fridge once opened, from the Québec government's Thermoguide+ (MAPAQ,
# media.mapaq.gouv.qc.ca/thermoguideplus, read 2026-12-23), by first name, for food neither guide
# above gives one for. The shortest of the range. Yogurt and kefir: owner's choice (2026-12-23) over
# Health Canada's 3 days and FoodKeeper's 1 day.
QC_OPENED = {
    'coffee cream': 7,     # "Crème": in the week
    'whipping cream': 7,
    'tofu': 7,             # firm; the app's time was a week already
    'sour cream': 14,      # 2-3 weeks
    'yogurt': 14,          # 2-3 weeks
    'kefir': 14,           # 2-3 weeks
    'soy milk': 7,         # "Boissons végétales", sold refrigerated or not: 7-10 days
    'almond milk': 7,
    'oat milk': 7,
    'plant milk': 7,
}

# Sold and kept cold, by first name: a day in the pantry, so that a wrong place never gives the
# months of its category (hummus: 90 days with the snacks, fresh pasta: a year with the dry one).
COLD = {'sandwich', 'fish sandwich', 'fresh pasta', 'hummus', 'guacamole', 'fresh salsa', 'cheesecake', 'cookie dough'}


def patties(english, french):
    """The names of patties made of this meat. FoodKeeper gives ground turkey (115) and ground lamb (50) 1 to
    2 days, like Health Canada's ground meat (page of 2024-04-11, read 2026-12-23). Raw or cooked is unclear:
    the shorter time. Burgers, with any word between, are read in shelfLife.ts (BURGER)."""
    return ([f'{english} {w}' for w in ('patty', 'patties', 'slider')] + [f'patties {english}', f'slider {english}']
            + [f'{w} {of}' for of in french for w in ('galette', 'galette de burger', 'slider')])


# Entries found only by the whole name, never inside a longer one: "Macaroni au fromage et poulet" is
# not the box, dishIn (shelfLife.ts) decides when a longer name is a sandwich, and "chicken brioche" is chicken.
WHOLE = {'sandwich', 'fish sandwich', 'mac and cheese', 'burger sauce', 'brioche', 'ground poultry'}

# Dry food that is in the fridge once cooked, by first name: the cooked food's time (FoodKeeper's
# "Pasta, cooked"), not the six months of its category.
COOKED = {'pasta': 177, 'mac and cheese': 177, 'egg noodles': 177}

# Plant drinks: how long the closed carton keeps (FoodKeeper only says "package use-by date"): the
# app's own time for one in the pantry.
# Yogurt and kefir: opened within FoodKeeper's 2 weeks from purchase, they get Québec's 2 weeks in full.
UNOPENED = {'yogurt': 28, 'kefir': 28, 'soy milk': 180, 'almond milk': 180, 'oat milk': 180, 'plant milk': 180}


class AISLE(str):
    """Marks where the entries after it are found in a Québec grocery store (M7: the shopping
    list is grouped by aisle). Not an entry itself."""


AISLES = ('produce', 'dairy', 'meat', 'bakery', 'pantry', 'frozen', 'beverages', 'other')

# Each entry: names (English first, then French) → a FoodKeeper ID, an HC key, or explicit days
# (dict). Names are matched in the app without accents, capitals or a final plural "s".
# The AI gives a short singular English name ("cheddar cheese"); people may type French.
FOODS = [
    # Dairy and eggs
    AISLE('dairy'),
    (['butter', 'beurre'], 1),
    (['buttermilk', 'babeurre'], 2),
    (['cheese', 'hard cheese', 'cheddar', 'cheddar cheese', 'swiss cheese', 'gouda', 'parmesan block',
      'fromage', 'fromage cheddar', 'cheddar fort', 'fromage suisse'], 3),
    (['parmesan', 'grated parmesan', 'parmesan rape'], 4),
    (['shredded cheese', 'grated cheese', 'mozzarella', 'fromage rape', 'fromage mozzarella'], 5),
    (['sliced cheese', 'cheese slice', 'processed cheese', 'fromage en tranche', 'tranche de fromage'], 6),
    (['brie', 'camembert', 'goat cheese', 'soft cheese', 'feta', 'fromage de chevre', 'fromage a pate molle'], 7),
    (['coffee cream', 'coffee creamer', 'creamer', 'cream', 'creme', 'creme a cafe', 'creme 10', 'creme 15'], 8),
    (['cottage cheese', 'fromage cottage'], 9),
    (['cream cheese', 'fromage a la creme'], 10),
    (['whipping cream', 'heavy cream', 'creme a fouetter', 'creme 35'], 14),
    (['half and half'], 13),
    (['eggnog', 'lait de poule'], 20),
    (['sour cream', 'creme sure'], {'fridge': 14, 'freezer': None, 'pantry': None}),
    (['dip', 'trempette'], 16),
    (['egg', 'eggs', 'oeuf', 'oeufs', 'egg carton'], 21),
    (['hard boiled egg', 'boiled egg', 'cooked egg', 'oeuf cuit', 'oeuf cuit dur', 'oeuf dur'], 23),
    (['egg white', 'egg yolk', 'raw egg white', 'blanc d oeuf', 'blancs d oeufs', 'jaune d oeuf', 'jaunes d oeufs'], 22),
    (['deviled egg', 'oeuf farci', 'oeufs farcis', 'egg muffin', 'egg mcmuffin', 'breakfast sandwich'], 24),
    (['liquid egg', 'liquid eggs', 'egg substitute', 'oeufs liquides', 'oeuf liquide', 'blancs d oeufs liquides'], 17),
    (['kefir', 'kéfir'], 25),
    (['margarine'], 26),
    # Milk: FoodKeeper says "package use-by date"; about a week once bought, 3 months frozen.
    (['milk', 'lait', 'chocolate milk', 'lait au chocolat', 'skim milk', 'lait ecreme', 'lait 2'],
     {'fridge': 7, 'freezer': 90, 'pantry': None}),
    (['lactose free milk', 'lait sans lactose'], 543),
    (['pudding', 'pouding'], {'fridge': 5, 'freezer': None, 'pantry': None}),
    (['whipped cream', 'creme fouettee'], 30),
    (['whipped topping', 'cool whip', 'garniture fouettee'], 32),
    (['yogurt', 'yoghurt', 'greek yogurt', 'yogourt', 'yogourt grec', 'yaourt', 'yaourt grec'], 33),
    (['ricotta'], 490),
    (['string cheese', 'fromage ficelle'], 544),
    (['cheese curd', 'fromage en grain', 'fromage en grains', 'crottes de fromage'], 628),
    (['ghee'], 649),
    (['soy milk', 'soy beverage', 'soy drink', 'boisson de soya', 'boisson de soja', 'lait de soya', 'lait de soja'], {'fridge': 7, 'freezer': None, 'pantry': 180}),
    (['almond milk', 'almond beverage', 'almond drink', 'boisson d amande', 'boisson aux amandes', 'lait d amande'], {'fridge': 7, 'freezer': None, 'pantry': 180}),
    (['oat milk', 'oat beverage', 'oat drink', 'boisson d avoine', 'lait d avoine'], {'fridge': 7, 'freezer': None, 'pantry': 180}),
    (['plant milk', 'plant based milk', 'plant beverage', 'plant based beverage', 'boisson vegetale', 'lait vegetal',
      'rice milk', 'rice beverage', 'boisson de riz', 'lait de riz', 'cashew milk', 'boisson de cajou', 'lait de cajou',
      'coconut beverage', 'boisson de coco', 'boisson de noix de coco'], {'fridge': 7, 'freezer': None, 'pantry': 180}),
    (['powdered milk', 'lait en poudre'], 465),
    (['evaporated milk', 'condensed milk', 'lait evapore', 'lait condense'], 383),
    # Meat (raw): Health Canada wins for ground meat
    AISLE('meat'),
    (['ground beef', 'ground pork', 'ground veal', 'ground lamb', 'ground meat', 'minced meat',
      # Raw ground meat sold for a dish (Québec groceries): not the cooked dish.
      'viande a tourtiere', 'melange a tourtiere', 'viande pour tourtiere', 'viande a pate chinois', 'viande a chili',
      'chili meat', 'viande a lasagne', 'viande a spaghetti', 'melange a pain de viande', 'meatloaf mix',
      'tourtiere crue', 'tourtiere non cuite', 'pain de viande cru', 'merguez',
      'boeuf hache', 'porc hache', 'veau hache', 'agneau hache', 'viande hachee',
      'steak hache', 'hache de boeuf', 'minced beef', 'beef mince', 'minced pork', 'minced veal', 'minced lamb', 'kefta',
      'ground bison', 'bison hache', 'ground venison', 'cerf hache', 'chevreuil hache', 'orignal hache',
      # Raw patties
      'burger patty', 'burger patties', 'hamburger patty', 'hamburger patties', 'beef patty', 'beef patties', 'beef burger',
      'boulette burger', 'boulette a burger', 'boulette de burger', 'boulette a hamburger', 'galette de boeuf', 'galette a burger',
      'burger de boeuf', 'hamburger meat', 'burger meat', 'viande a hamburger', 'viande a burger',
      *patties('lamb', ['agneau', "d'agneau", "à l'agneau"])], 'ground'),
    (['ground chicken', 'ground turkey', 'poulet hache', 'dinde hachee', 'minced chicken', 'minced turkey',
      *patties('turkey', ['dinde', 'de dinde', 'à la dinde', 'dindon', 'de dindon', 'au dindon'])], 'ground'),
    # Only as the whole name. Longer ones, and the other burgers, patties and meatballs, are read in
    # shelfLife.ts (isGround): Health Canada counts "burgers, sausages, meatballs" with ground meat.
    (['ground poultry', 'minced poultry', 'volaille hachee', 'dindon hache', 'dindon hachee', 'dinde hache', 'poulet hachee',
      'hache de dindon', 'hache de dinde', 'hache de poulet', 'hache de volaille'], 'ground'),
    (['beef', 'steak', 'roast beef', 'beef roast', 'stewing beef', 'boeuf', 'bifteck', 'roti de boeuf',
      'cubes de boeuf', 'boeuf a ragout', 'cubes a ragout', 'viande a ragout', 'stew meat', 'beef stew meat', 'stewing meat',
      'ribeye', 'rib eye', 'sirloin', 'surlonge', 'brisket', 'poitrine de boeuf', 'bavette', 'flank steak', 'faux filet',
      'contre filet', 'entrecote', 'filet mignon', 'short ribs', 'cotes courtes'], 40),
    (['pork', 'pork chop', 'pork loin', 'pork roast', 'pork tenderloin', 'porc', 'cotelette de porc',
      'longe de porc', 'roti de porc', 'filet de porc'], 64),
    (['ribs', 'pork ribs', 'cotes levees'], 72),
    (['lamb', 'lamb chop', 'agneau', 'cotelette d agneau'], 51),
    (['veal', 'veau'], 56),
    (['bacon', 'lard', 'lardon'], 79),
    (['ham', 'jambon'], 85),
    (['hot dog', 'wiener', 'saucisse a hot dog', 'hot-dog'], 98),
    (['sausage', 'raw sausage', 'saucisse', 'saucisses', 'saucisse de porc', 'saucisses de porc', 'saucisse de boeuf',
      'saucisse de poulet', 'saucisse de dinde', 'saucisse d agneau', 'saucisse italienne', 'saucisses italiennes',
      'saucisse a dejeuner', 'breakfast sausage', 'sausage roll', 'sausage rolls'], 102),
    (['smoked sausage', 'kielbasa', 'saucisse fumee'], 103),
    (['pepperoni', 'salami', 'saucisson'], 104),
    (['deli meat', 'sandwich meat', 'viande a sandwich', 'viande sandwich', 'cold cut', 'sliced turkey', 'sliced ham', 'charcuterie', 'viande froide',
      'jambon tranche', 'dinde tranchee'], 192),
    (['corned beef', 'smoked meat', 'boeuf fume', 'viande fumee'], 81),
    (['pastrami'], 665),
    (['prosciutto'], 675),
    # Québec's "Pâtés et viandes à tartiner (rillettes, terrines, cretons)": 5 to 7 days (Thermoguide+,
    # read 2026-12-23); FoodKeeper says 1 to 2 days in one entry and 7 in two others.
    (['pâté', 'pâté de foie', 'pate de foie', 'pâté de campagne', 'pate de campagne', 'liver pate', 'creton', 'cretons',
      'terrine', 'rillettes', 'foie gras', 'mousse de foie', 'head cheese', 'fromage de tete', 'tete fromagee'],
     {'fridge': 5, 'freezer': 60, 'pantry': None}),
    (['végé-pâté', 'végépâté', 'vegepate', 'vegetable pate'], {'fridge': 5, 'freezer': 60, 'pantry': None}),
    # Raw or barely cooked meat and fish: 24 hours (Thermoguide+).
    (['tartare', 'beef tartare', 'steak tartare', 'tartare de boeuf', 'tartare de saumon', 'carpaccio'],
     {'fridge': 1, 'freezer': None, 'pantry': None}),
    (['sushi', 'sushis', 'sashimi', 'ceviche', 'poke bowl', 'maki', 'california roll', 'sushi roll', 'spicy tuna roll',
      'spicy salmon roll', 'dragon roll', 'salmon roll', 'tuna roll', 'shrimp tempura roll'], {'fridge': 1, 'freezer': None, 'pantry': None}),
    (['liver', 'foie', 'foie de veau', 'foie de porc', 'foie de boeuf', 'foie de poulet',
      'beef tongue', 'langue de boeuf', 'langue de porc', 'beef heart', 'pork heart',
      'coeur de boeuf', 'coeur de porc', 'coeur de poulet', 'rognons de veau', 'rognons de boeuf',
      'chicken gizzard', 'gesiers de poulet', 'tripes', 'ris de veau', 'sweetbread'], 77),
    (['chorizo'], 630),
    (['bratwurst'], 638),
    (['bison'], 621),
    (['rabbit', 'lapin'], 595),
    (['jerky', 'beef jerky', 'boeuf seche'], 109),
    (['canadian bacon', 'peameal bacon', 'bacon de dos'], 518),
    # Poultry: Health Canada
    (['chicken', 'whole chicken', 'poulet', 'poulet entier', 'turkey', 'dinde', 'dinde entiere',
      'cornish hen', 'duck', 'canard', 'quail', 'caille', 'goose', 'oie', 'pheasant', 'faisan', 'pintade'], 'poultry_whole'),
    (['chicken breast', 'chicken thigh', 'chicken leg', 'chicken wing', 'chicken drumstick',
      'turkey breast', 'poitrine de poulet', 'cuisse de poulet', 'aile de poulet', 'pilon de poulet',
      'poitrine de dinde', 'haut de cuisse'], 'poultry_pieces'),
    (['chicken nugget', 'chicken strip', 'fish stick', 'fish finger', 'batonnet de poisson', 'pepite de poulet', 'croquette de poulet', 'lanieres de poulet'], 134),
    (['rotisserie chicken', 'cooked chicken', 'poulet roti', 'poulet cuit'], 'leftover_poultry_fish'),
    (['turkey bacon', 'bacon de dinde'], 431),
    # Fish and seafood: Health Canada
    (['fish', 'cod', 'haddock', 'sole', 'tilapia', 'halibut', 'pollock', 'white fish', 'poisson',
      'morue', 'aiglefin', 'goberge', 'fletan', 'doré', 'dore', 'fish cake', 'cod cake', 'basa', 'walleye', 'perch',
      'perchaude', 'sea bass', 'loup de mer', 'mahi mahi', 'swordfish', 'espadon', 'grouper', 'snapper',
      'vivaneau', 'turbot', 'monkfish', 'lotte', 'catfish', 'barbotte', 'pike', 'brochet', 'flounder', 'plie'], 'fish_lean'),
    (['salmon', 'trout', 'mackerel', 'sardine', 'tuna steak', 'saumon', 'truite', 'maquereau', 'salmon cake', 'tuna cake',
      'herring', 'hareng', 'arctic char', 'omble chevalier', 'fresh tuna', 'thon frais', 'steak de thon', 'eel', 'anguille'],
     'fish_fatty'),
    (['shrimp', 'scallop', 'crab', 'lobster', 'mussel', 'clam', 'oyster', 'squid', 'crevette', 'petoncle',
      'crabe', 'homard', 'moule', 'palourde', 'huitre', 'calmar', 'seafood', 'fruits de mer', 'crab cake', 'shrimp cake',
      'octopus', 'pieuvre', 'poulpe', 'langoustine', 'crawfish', 'ecrevisse', 'whelk', 'buccin'],
     'shellfish'),
    (['smoked salmon', 'smoked fish', 'saumon fume', 'poisson fume'], 167),
    (['cooked fish', 'poisson cuit'], 'leftover_poultry_fish'),
    (['surimi', 'imitation crab', 'goberge a saveur de crabe'], {'fridge': 7, 'freezer': 270, 'pantry': None}),
    (['canned tuna', 'tuna', 'thon', 'thon en conserve'], 618),
    (['canned salmon', 'canned fish', 'canned sardine', 'saumon en conserve', 'sardines en conserve'], 619),
    (['anchovy', 'anchois'], 673),
    (['caviar'], 147),
    # Vegetarian proteins
    AISLE('produce'),
    (['tofu'], 168),
    (['miso'], 169),
    (['tempeh'], 328),
    (['veggie burger', 'veggie burger patty', 'veggie burger patties', 'plant based burger', 'burger vegetarien', 'galette vegetarienne'], 327),
    (['hummus', 'houmous'], 181),
    # Leftovers and prepared food: Health Canada
    AISLE('other'),
    # Leftovers and cooked dishes keep a week in the fridge (owner decision 2026-12-20; Health
    # Canada says 3 to 4 days). Plain cooked meat keeps Health Canada's time.
    (['leftover', 'leftovers', 'reste', 'restes', 'casserole', 'chili', 'stew', 'ragout', 'pate chinois',
      'lasagna', 'lasagne', 'spaghetti sauce leftover', 'meal', 'repas', 'plat cuisine',
      'pizza leftover', 'reste de pizza'], {'fridge': 7, 'freezer': 60, 'pantry': None}),
    # Dishes known by name, like the leftovers above (Thermoguide+: 5 to 7 days once cooked).
    (['meat pie', 'tourtiere', 'cipaille', 'cipate', 'chicken pot pie', 'pot pie', 'pâté à la viande', 'pate a la viande',
      'pâté au poulet', 'pate au poulet', 'pâté au saumon', 'pate au saumon', 'pâté mexicain', 'vol au vent'],
     {'fridge': 7, 'freezer': 60, 'pantry': None}),
    (['shepherd pie', 'pâté chinois'], {'fridge': 7, 'freezer': 60, 'pantry': None}),
    (['meatloaf', 'meat loaf', 'pain de viande'], {'fridge': 7, 'freezer': 60, 'pantry': None}),
    (['meat sauce', 'bolognese', 'sauce a la viande', 'sauce bolognaise'], {'fridge': 7, 'freezer': 60, 'pantry': None}),
    (['mashed potato', 'puree de pommes de terre', 'pommes de terre en puree', 'patates pilees'],
     {'fridge': 5, 'freezer': 60, 'pantry': None}),
    (['spring roll', 'egg roll', 'rouleau de printemps', 'rouleau imperial'], {'fridge': 5, 'freezer': 60, 'pantry': None}),
    (['rice pudding', 'pudding au riz', 'pouding au riz', 'riz au lait', 'creme brulee', 'creme caramel', 'flan'],
     {'fridge': 5, 'freezer': None, 'pantry': None}),
    (['cooked meat', 'viande cuite'], 'leftover_meat'),
    # Health Canada, "Cooked meat, stews, egg or vegetable dishes": 3 to 4 days, 2 to 3 months frozen
    # (page of 2024-04-11, read 2026-12-23); the same for an opened package of lunch meat. Québec says
    # 5 to 7 days for cooked dishes, "around five" when they are not cooked and rich in protein.
    # The app reads these in a longer name too (dishIn in shelfLife.ts).
    (['sandwich', 'sandwiches', 'panini', 'sous marin', 'blt', 'grilled cheese', 'croque monsieur', 'croque madame',
      'burger', 'hamburger', 'cheeseburger', 'omelette', 'omelet', 'frittata'], 'leftover_meat'),
    # With fish that has no time of its own (canned tuna): two days, like the fish category.
    (['fish sandwich', 'tuna sandwich', 'sandwich au thon'], {'fridge': 2, 'freezer': 60, 'pantry': None}),
    (['soup', 'broth', 'homemade soup', 'soupe', 'potage', 'bouillon maison', 'homemade stock', 'homemade broth',
      'homemade chicken stock', 'homemade chicken broth', 'bouillon de poulet maison', 'bouillon de boeuf maison',
      'fond de volaille maison', 'veloute', 'creme de brocoli', 'creme de poireaux', 'creme de legumes', 'creme de tomates',
      'creme de tomate', 'creme de carottes', 'creme de courge', 'creme de chou fleur',
      'creme d asperges', 'creme de celeri', 'creme de poulet', 'creme de navet', 'creme de patates douces'], 'soup'),
    (['cooked pasta', 'pates cuites'], 177),
    (['cooked rice', 'riz cuit', 'fried rice', 'riz frit', 'rice bowl', 'bol de riz', 'rice salad', 'salade de riz',
      'quinoa salad', 'salade de quinoa', 'couscous salad', 'salade de couscous', 'taboule', 'tabbouleh',
      'lentil salad', 'salade de lentilles', 'rice ball', 'boulettes de riz', 'onigiri', 'risotto'], 178),
    # FoodKeeper's leftovers without meat: cooked vegetables, rice or potatoes.
    (['cooked potato', 'boiled potato', 'baked potato', 'pommes de terre cuites', 'patates cuites',
      'pomme de terre cuite', 'patate cuite', 'cooked vegetables', 'legumes cuits'], 174),
    (['cut fruit', 'fruits coupes', 'fruit salad', 'salade de fruits'], {'fridge': 3, 'freezer': 240, 'pantry': None}),
    (['guacamole'], 180),
    (['potato salad', 'salade de patates', 'salade de pommes de terre'], 191),
    (['pasta salad', 'macaroni salad', 'salade de pates', 'salade de macaroni'], 420),
    (['egg salad', 'salade aux oeufs'], 190),
    # Tuna salad keeps like the other deli salads (Health Canada: 3 to 5 days).
    (['chicken salad', 'salade de poulet', 'tuna salad', 'salade de thon'], 418),
    (['coleslaw', 'salade de chou'], 603),
    (['fresh salsa', 'salsa fraiche', 'pico de gallo'], 572),
    (['quiche'], 211),
    (['frozen meal', 'frozen dinner', 'repas surgele', 'mets surgele'], 330),
    (['frozen pizza', 'pizza', 'pizza surgelee', 'pizza pepperoni', 'pizza toute garnie', 'pizza fromage',
      'pizza jambon fromage', 'pizza pepperoni fromage', 'pizza hawaienne'], 571),
    (['spaghetti sauce', 'pasta sauce', 'tomato sauce', 'marinara', 'sauce a spaghetti', 'sauce tomate',
      'sauce pour pates'], 359),
    (['poutine sauce', 'gravy', 'sauce poutine', 'sauce a poutine', 'sauce brune'], 344),
    # Bakery
    AISLE('bakery'),
    (['bread', 'sliced bread', 'roll', 'bun', 'pita', 'naan', 'flatbread', 'english muffin', 'pain',
      'pain tranche', 'petit pain', 'pain pita', 'pain naan', 'muffin anglais', 'hamburger bun',
      'hot dog bun', 'pain a hamburger', 'pain a hot dog', 'sandwich bread', 'pain burger', 'pain hamburger'], 195),
    (['brioche', 'brioche au beurre', 'butter brioche', 'brioche tranchee', 'sliced brioche', 'brioche tressee'], 195),
    (['baguette', 'french bread', 'pain francais'], {'fridge': 3, 'freezer': 90, 'pantry': 2}),
    (['bagel'], 449),
    (['tortilla', 'wrap', 'tortillas'], 196),
    (['corn tortilla', 'tortilla de mais'], 553),
    (['cake', 'muffin', 'gateau', 'banana bread', 'pain aux bananes', 'gingerbread', 'pain d epices'], 197),
    (['cheesecake', 'gateau au fromage'], 198),
    (['cookie', 'biscuit', 'biscuits'], 199),
    (['donut', 'doughnut', 'beigne'], 202),
    (['croissant', 'chocolatine', 'pain au chocolat', 'danish', 'pastry', 'viennoiserie', 'patisserie'], 204),
    (['pie', 'fruit pie', 'apple pie', 'tarte', 'tarte aux pommes', 'apple crisp', 'fruit crisp', 'croustade',
      'apple crumble', 'fruit crumble', 'berry crumble', 'crumble aux pommes', 'crumble aux fruits'], 207),
    (['pie crust', 'pastry dough', 'croute a tarte', 'pate a tarte'], 554),
    (['puff pastry', 'pate feuilletee'], 551),
    (['cookie dough', 'pate a biscuits'], 247),
    (['waffle', 'pancake', 'gaufre', 'crepe'], 321),
    # Fruit
    AISLE('produce'),
    (['apple', 'pomme'], 248),
    (['apricot', 'abricot'], 249),
    (['avocado', 'avocat'], 250),
    (['banana', 'banane'], 251),
    (['blueberry', 'bleuet', 'bleuets', 'myrtille'], 254),
    (['blackberry', 'mure', 'currant', 'gadelle'], 253),
    (['cherry', 'cerise'], 483),
    (['lemon', 'lime', 'orange', 'grapefruit', 'clementine', 'mandarin', 'tangerine', 'citrus', 'citron',
      'pamplemousse', 'mandarine', 'agrume'], 256),
    (['coconut', 'noix de coco'], 258),
    (['cranberry', 'canneberge', 'atoca'], 259),
    (['date', 'datte'], 260),
    (['grape', 'raisin'], 261),
    (['kiwi'], 263),
    (['melon', 'cantaloupe', 'honeydew', 'melon miel'], 496),
    (['watermelon', 'melon d eau', 'pasteque'], 495),
    (['mango', 'papaya', 'mangue', 'papaye'], 265),
    (['peach', 'nectarine', 'plum', 'pear', 'peche', 'prune', 'poire'], 266),
    (['pineapple', 'ananas'], 267),
    (['plantain', 'banane plantain'], 268),
    (['pomegranate', 'grenade'], 269),
    (['strawberry', 'fraise'], 481),
    (['raspberry', 'framboise'], 482),
    (['berry', 'berries', 'petits fruits', 'fruits des champs'], 253),
    (['frozen fruit', 'frozen berry', 'fruits surgeles', 'petits fruits surgeles'], 315),
    (['dried fruit', 'dried cranberry', 'fruits seches', 'raisins secs', 'canneberges sechees', 'dried strawberry', 'dried apple',
      'dried cranberries', 'dried strawberries', 'dried blueberries', 'dried cherries',
      'dried mango', 'dried apricot', 'dried fig', 'dried blueberry', 'dried cherry', 'fraises sechees', 'pommes sechees',
      'mangues sechees', 'abricots secs', 'abricots seches', 'figues sechees', 'bleuets seches', 'cerises sechees'], 379),
    (['applesauce', 'apple sauce', 'compote de pommes', 'compote', 'puree de pommes'], 370),
    (['fruit cup', 'canned fruit', 'coupe de fruits', 'fruits en conserve'], 373),
    # Vegetables
    (['asparagus', 'asperge'], 271),
    (['green bean', 'snow pea', 'pea', 'haricot', 'haricot vert', 'pois', 'pois mange-tout'], 273),
    (['beet', 'betterave'], 274),
    (['bok choy', 'pak choi'], 275),
    (['broccoli', 'brocoli', 'rapini'], 276),
    (['brussels sprout', 'chou de bruxelles'], 277),
    (['cabbage', 'chou', 'red cabbage', 'chou rouge'], 278),
    (['carrot', 'parsnip', 'carotte', 'panais'], 279),
    (['baby carrot', 'mini carotte', 'carottes nantaises'], 491),
    (['cauliflower', 'chou-fleur', 'chou fleur'], 280),
    (['celery', 'celeri'], 281),
    (['celery root', 'celeriac', 'celeri-rave'], 661),
    (['corn', 'corn on the cob', 'mais', 'ble d inde', 'epi de mais'], 282),
    (['cucumber', 'concombre'], 283),
    (['eggplant', 'aubergine'], 284),
    (['garlic', 'ail'], 285),
    (['ginger', 'gingembre'], 286),
    (['greens', 'collard', 'legumes verts'], 287),
    (['kale', 'chou frise', 'chou kale'], 423),
    (['leek', 'poireau'], 289),
    (['lettuce', 'romaine', 'iceberg', 'laitue'], 290),
    (['spinach', 'leaf lettuce', 'epinard', 'epinards'], 291),
    (['salad mix', 'bagged salad', 'mesclun', 'spring mix', 'salade', 'salade en sac', 'melange printanier'], 415),
    (['arugula', 'roquette'], 678),
    (['mushroom', 'champignon'], 292),
    (['onion', 'red onion', 'shallot', 'oignon', 'oignon rouge', 'echalote', 'echalote francaise',
      # Cut from the vegetable, not the breaded ones ("onion rings").
      'red onion ring', 'raw onion ring', 'rondelle d oignon rouge', 'rondelle d oignon frais', 'rondelle d oignon cru'], 294),
    (['green onion', 'scallion', 'oignon vert', 'echalote verte'], 295),
    (['pepper', 'bell pepper', 'green pepper', 'red pepper', 'poivron', 'poivron rouge', 'poivron vert'], 296),
    (['hot pepper', 'jalapeno', 'chili pepper', 'piment', 'piment fort'], 548),
    (['potato', 'patate', 'pomme de terre'], 297),
    (['sweet potato', 'yam', 'patate douce'], 422),
    (['pumpkin', 'citrouille'], 298),
    (['radish', 'radis'], 299),
    (['zucchini', 'summer squash', 'courgette', 'courgette italienne'], 302),
    (['squash', 'butternut squash', 'winter squash', 'courge', 'courge musquee', 'courge butternut'], 303),
    (['tomato', 'tomate'], {'fridge': 5, 'freezer': 60, 'pantry': 5}),
    (['cherry tomato', 'tomate cerise'], 600),
    (['turnip', 'rutabaga', 'navet'], 307),
    (['herbs', 'fresh herbs', 'fines herbes'], 288),
    (['parsley', 'persil'], 611),
    (['cilantro', 'coriander', 'coriandre'], 506),
    (['basil', 'basilic'], 509),
    (['mint', 'menthe'], 507),
    (['bean sprout', 'fève germee', 'feves germees'], 549),
    (['frozen vegetable', 'frozen vegetables', 'mixed vegetables', 'legumes surgeles', 'macedoine'], 331),
    (['frozen fries', 'french fries', 'hash brown', 'frites', 'frites surgelees'], 313),
    (['kimchi'], 493),
    # Pantry staples
    AISLE('pantry'),
    (['flour', 'all purpose flour', 'farine', 'farine tout usage'], 222),
    (['whole wheat flour', 'farine de ble entier'], 223),
    (['baking powder', 'poudre a pate'], 212),
    (['baking soda', 'bicarbonate de soude'], 213),
    (['cream of tartar', 'creme de tartre'], 212),
    (['cake mix', 'brownie mix', 'melange a gateau'], 215),
    (['pancake mix', 'melange a crepes'], 214),
    (['chocolate', 'chocolate chips', 'chocolat', 'pepites de chocolat', 'brisures de chocolat'], 216),
    (['cocoa', 'cacao', 'hot chocolate mix', 'chocolat chaud'], 217),
    (['cornstarch', 'fecule de mais', 'potato starch', 'fecule de pomme de terre', 'fecule'], 220),
    (['cornmeal', 'polenta', 'farine de mais', 'semoule de mais'], 218),
    (['oil', 'olive oil', 'vegetable oil', 'canola oil', 'huile', 'huile d olive', 'huile vegetale',
      'huile de canola'], 227),
    # Garlic in oil can carry botulism: a week in the fridge (Health Canada).
    (['garlic oil', 'garlic in oil', 'huile a l ail', 'ail dans l huile'], {'fridge': 7, 'freezer': 60, 'pantry': 30}),
    (['cooking spray', 'enduit a cuisson'], 229),
    (['shortening', 'graisse vegetale', 'crisco'], 230),
    (['spice', 'spices', 'epice', 'epices', 'cinnamon', 'cannelle', 'cumin', 'paprika', 'chili powder',
      'garlic powder', 'onion powder', 'poudre d ail', 'poudre de chili', 'oregano', 'thyme'], 238),
    (['dried herbs', 'herbes sechees'], 236),
    (['sugar', 'brown sugar', 'icing sugar', 'sucre', 'cassonade', 'sucre a glacer'], 240),
    (['salt', 'sel'], 468),
    (['black pepper', 'poivre'], 469),
    (['vanilla', 'vanilla extract', 'vanille', 'extrait de vanille'], 530),
    (['yeast', 'levure'], 561),
    (['pasta', 'spaghetti', 'macaroni', 'penne', 'noodles', 'pates', 'nouilles', 'vermicelle',
      'vermicelli', 'rice noodles', 'nouilles de riz', 'fusilli', 'rigatoni', 'linguine', 'fettuccine', 'rotini', 'farfalle',
      'cavatappi', 'orzo', 'coquillettes'], 335),
    # Boxes: like dry pasta, but another food (a recipe's macaroni is not Kraft Dinner).
    (['mac and cheese', 'mac n cheese', 'macaroni and cheese', 'macaroni au fromage', 'mac cheese', 'macaroni cheese', 'macaroni et fromage', 'kraft dinner', 'hamburger helper'], 335),
    (['egg noodles', 'nouilles aux oeufs'], 336),
    # Without "fresh" in the name they may also be the dry ones of the pantry: that time stays there.
    (['ravioli', 'tortellini'], 332),
    (['fresh pasta', 'pates fraiches', 'fresh ravioli', 'fresh tortellini', 'ravioli frais', 'tortellini frais',
      'fresh noodles', 'nouilles fraiches', 'korean rice cake', 'fresh rice cake', 'tteok', 'tteokbokki'], 332),
    (['rice', 'white rice', 'basmati rice', 'jasmine rice', 'riz', 'riz basmati', 'riz blanc',
      'minute rice', 'instant rice'], 338),
    (['brown rice', 'riz brun'], 339),
    (['quinoa'], 425),
    (['couscous', 'bulgur', 'boulgour'], 637),
    (['oats', 'oatmeal', 'rolled oats', 'gruau', 'flocons d avoine'], 375),
    (['cereal', 'cereals', 'cereale', 'cereales'], 374),
    (['granola'], 555),
    (['granola bar', 'cereal bar', 'barre tendre', 'barre granola', 'fruit bar', 'strawberry bar', 'blueberry bar', 'apple bar',
      'barre aux fruits', 'barre de fruits', 'barre aux fraises', 'barre aux bleuets', 'barre aux pommes', 'barre de cereales',
      'oat bar', 'barre d avoine', 'protein bar', 'barre proteinee'], 658),
    (['lentil', 'lentille', 'lentilles', 'red lentil'], 334),
    (['dried beans', 'chickpeas dried', 'feves seches', 'haricots secs'], 333),
    (['split peas', 'pois casses'], 337),
    (['canned beans', 'chickpea', 'chickpeas', 'kidney beans', 'black beans', 'baked beans', 'pois chiches',
      'haricots rouges', 'feves au lard', 'canned corn', 'canned vegetable', 'canned soup', 'soupe en conserve',
      'canned tomato', 'diced tomato', 'tomates en des', 'conserve', 'canned goods',
      'creamed corn', 'cream corn', 'mais en creme', 'cream of mushroom', 'creme de champignons'], 372),
    (['sun dried tomato', 'dried tomato', 'tomate sechee'], 397),
    (['cranberry sauce', 'sauce aux canneberges'], 565),
    (['tomato paste', 'pate de tomate'], 501),
    (['breadcrumbs', 'panko', 'chapelure'], 643),
    (['crackers', 'craquelins', 'biscuits soda', 'rice cake', 'galette de riz', 'galette de mais'], 377),
    (['chips', 'onion ring chips', 'onion ring flavoured chips', 'onion ring flavored chips', 'croustilles rondelles d oignon',
      'croustilles saveur rondelles d oignon', 'chips rondelles d oignon', 'chips saveur rondelles d oignon', 'potato chips', 'croustilles'], 392),
    (['pretzels', 'bretzels'], 394),
    (['popcorn', 'mais souffle'], 391),
    (['nuts', 'mixed nuts', 'noix', 'trail mix', 'melange montagnard', 'melange du randonneur'], 386),
    (['almond', 'amande', 'amandes', 'almond paste', 'marzipan', 'pate d amande', 'massepain'], 438),
    (['peanut', 'arachide', 'arachides', 'cacahuete', 'pinotte'], 442),
    (['walnut', 'noix de grenoble'], 446),
    (['cashew', 'noix de cajou'], 439),
    (['pecan', 'pacane'], 444),
    (['pistachio', 'pistache'], 445),
    (['peanut butter', 'beurre d arachide', 'beurre de peanut', 'beurre de pinotte'], 387),
    (['almond butter', 'beurre d amande'], 466),
    (['nutella', 'chocolate hazelnut spread', 'tartinade choco-noisette', 'tartinade aux noisettes'],
     {'fridge': None, 'freezer': None, 'pantry': 365}),
    (['marshmallow', 'guimauve'], 381),
    (['dry soup mix', 'bouillon cube', 'soup mix', 'melange a soupe', 'cube de bouillon'], 396),
    (['broth carton', 'stock', 'chicken broth', 'beef broth', 'vegetable broth', 'bouillon',
      'bouillon de poulet', 'bouillon de boeuf', 'bouillon de legumes'], 486),
    (['coconut milk', 'lait de coco'], 602),
    (['instant potato', 'puree instantanee'], 393),
    (['stuffing mix', 'farce'], 464),
    (['seeds', 'chia', 'chia seeds', 'graines de chia', 'flax', 'lin', 'graines de lin', 'sunflower seeds',
      'graines de tournesol'], 573),
    (['sesame seeds', 'graines de sesame'], 613),
    # Condiments and sauces
    AISLE('pantry'),
    (['barbecue sauce', 'bbq sauce', 'sauce barbecue', 'sauce bbq'], 340),
    (['honey', 'miel'], 345),
    (['horseradish', 'raifort'], 346),
    (['jam', 'jelly', 'fruit spread', 'confiture', 'gelee', 'tartinade de fruits', 'marmelade', 'pepper jelly',
      'apple butter', 'beurre de pomme'], 347),
    (['ketchup', 'chili sauce', 'cocktail sauce', 'sauce chili'], 348),
    (['marinade'], 349),
    (['mayonnaise', 'mayo'], 350),
    (['burger sauce', 'hamburger sauce', 'sauce burger', 'sauce hamburger', 'sauce a burger', 'sauce a hamburger'], 350),
    (['mustard', 'dijon mustard', 'yellow mustard', 'moutarde', 'moutarde de dijon', 'moutarde a l ancienne'], 351),
    (['olive', 'olives'], 352),
    (['pickle', 'pickles', 'cornichon', 'cornichons', 'marinade a l aneth', 'pickled onion', 'pickled beet',
      'oignon marine', 'pickled onion ring', 'rondelle d oignon marine', 'rondelle d oignon marinee', 'betterave marinee', 'pickled egg', 'oeuf dans le vinaigre', 'oeuf marine'], 353),
    (['relish'], 500),
    (['pesto'], 354),
    (['salad dressing', 'dressing', 'vinaigrette', 'caesar dressing', 'ranch', 'vinaigrette cesar'], 625),
    (['creamy dressing', 'vinaigrette cremeuse'], 623),
    (['salsa', 'taco sauce', 'sauce a tacos'], 357),
    (['soy sauce', 'teriyaki sauce', 'sauce soya', 'sauce soja', 'sauce teriyaki'], 360),
    (['vinegar', 'white vinegar', 'vinaigre', 'vinaigre blanc'], 361),
    (['apple cider vinegar', 'vinaigre de cidre'], 557),
    (['balsamic vinegar', 'vinaigre balsamique'], 669),
    (['worcestershire sauce', 'sauce worcestershire'], 362),
    (['hot sauce', 'sriracha', 'sauce piquante', 'tabasco'], 559),
    (['hoisin sauce', 'oyster sauce', 'sauce hoisin', 'sauce aux huitres', 'fish sauce', 'sauce de poisson',
      'sauce poisson'], 434),
    (['curry paste', 'pate de cari', 'pate de curry'], 560),
    (['tahini', 'tahin'], 416),
    (['maple syrup', 'sirop d erable'], 534),
    (['syrup', 'pancake syrup', 'sirop', 'sirop de table'], 398),
    (['molasses', 'melasse'], 384),
    (['corn syrup', 'sirop de mais'], 650),
    (['chocolate syrup', 'sirop de chocolat'], 376),
    (['lemon juice', 'jus de citron'], 448),
    (['lime juice', 'jus de lime'], 447),
    (['beef extract', 'bovril'], {'fridge': 180, 'freezer': None, 'pantry': 365}),
    (['capers', 'caprons', 'capres'], {'fridge': 180, 'freezer': None, 'pantry': 365}),
    (['bacon bits', 'miettes de bacon'], 371),
    # Beverages
    AISLE('beverages'),
    (['coffee', 'ground coffee', 'cafe', 'cafe moulu'], 541),
    (['coffee beans', 'cafe en grains'], 400),
    (['instant coffee', 'cafe instantane'], 402),
    (['tea', 'tea bags', 'the', 'sachets de the', 'tisane', 'herbal tea'], 410),
    (['juice', 'fruit juice', 'apple juice', 'jus', 'jus de fruits', 'jus de pomme', 'punch'], 404),
    (['juice box', 'boite a jus'], 405),
    (['orange juice', 'jus d orange'], 455),
    (['frozen juice', 'juice concentrate', 'jus concentre', 'jus congele'], 319),
    (['vegetable juice', 'tomato juice', 'v8', 'jus de legumes', 'jus de tomate'],
     {'fridge': 7, 'freezer': None, 'pantry': 540}),
    (['soda', 'pop', 'soft drink', 'cola', 'tonic water', 'ginger ale', 'sparkling water', 'boisson gazeuse',
      'liqueur', 'eau petillante', 'soda tonique', 'canned soda'], {'fridge': 270, 'freezer': None, 'pantry': 270}),
    (['water', 'bottled water', 'eau', 'eau en bouteille'], 413),
    (['coconut water', 'eau de coco'], 660),
    (['sports drink', 'gatorade', 'boisson pour sportifs'], {'fridge': 270, 'freezer': None, 'pantry': 270}),
    (['beer', 'biere', 'cider', 'cidre'], {'fridge': 180, 'freezer': None, 'pantry': 180}),
    (['wine', 'red wine', 'vin', 'vin rouge'], 462),
    (['white wine', 'sparkling wine', 'vin blanc', 'vin mousseux'], 463),
    (['liquor', 'spirits', 'alcool', 'spiritueux'], 539),
    # Frozen snacks and desserts
    AISLE('frozen'),
    # Breaded and fried, not the vegetable. Freezer: FoodKeeper's frozen fries (313). Fridge: Health Canada's
    # cooked dishes, 3 to 4 days.
    (['onion rings', 'rondelle d oignon', 'rondelles d oignons'], {'fridge': 3, 'freezer': 365, 'pantry': 1}),
    (['ice cream', 'creme glacee'], 317),
    # FoodKeeper has no frozen yogurt: it keeps like ice cream, not like the yogurt in the fridge.
    (['frozen yogurt', 'frozen yogourt', 'frozen yoghurt', 'frozen greek yogurt', 'froyo', 'yogourt glace', 'yaourt glace',
      'yogourt grec glace', 'yaourt grec glace', 'barre glacee au yogourt',
      'frozen strawberry yogurt', 'frozen vanilla yogurt'], 317),
    (['popsicle', 'ice pop', 'sucette glacee'], 318),
    (['sorbet', 'sherbet'], 324),
    # Baby food
    AISLE('pantry'),
    (['baby food', 'baby food jar', 'baby food pouch', 'puree pour bebe', 'nourriture pour bebe'], 363),
    (['baby cereal', 'cereales pour bebe'], {'fridge': None, 'freezer': None, 'pantry': 365}),
    (['infant formula', 'formula', 'lait maternise', 'preparation pour nourrissons'], 369),
]


def norm(name):
    """Same as normalizeFoodName in apps/web/src/lib/shelfLife.ts."""
    s = re.sub('(p[âa]t)é', r'\1ee', unicodedata.normalize('NFC', name), flags=re.I)
    s = unicodedata.normalize('NFD', s)
    s = ''.join(c for c in s if not unicodedata.category(c).startswith('M')).lower()
    words = re.sub(r'[^a-z0-9]+', ' ', s).split()
    return ' '.join(w[:-1] if len(w) > 3 and w[-1] in 'sx' and not w.endswith('ss') else w for w in words)


def rows(sheet):
    out = []
    for r in sheet:
        o = {}
        for c in r:
            o.update(c)
        out.append(o)
    return out


def days_for(p, place):
    for f in FIELDS[place]:
        metric = p.get(f + '_Metric')
        if not metric:
            continue
        if metric == 'Indefinitely':
            return NEVER
        if metric not in UNIT_DAYS:  # "Package use-by date", "When Ripe", "Not Recommended"
            return None
        n = p.get(f + '_Min') or p.get(f + '_Max')
        if n is None:
            continue
        return int(round(float(n) * UNIT_DAYS[metric]))
    return None


def opened_days(p, entry):
    """Days once opened per place, where FoodKeeper gives a number shorter than the normal time."""
    out = {}
    for place, field in OPENED.items():
        days = days_for({k: v for k, v in p.items() if k.startswith(field)}, place)
        normal = entry.get(place)
        if isinstance(days, int) and days > 0 and (normal in (None, NEVER) or days < normal):
            out[place] = days
    return out


def main():
    raw = SRC.read_bytes()
    data = json.loads(raw)
    sheets = {s['name']: s['data'] for s in data['sheets']}
    products = {int(p['ID']): p for p in rows(sheets['Product'])}
    for i, fix in CORRECTIONS.items():
        products[i].update(fix)
    foods = []
    seen = {}
    aisle = None
    for item in FOODS:
        if isinstance(item, AISLE):
            assert item in AISLES, item
            aisle = str(item)
            continue
        if aisle is None:
            raise SystemExit('the first entry needs an AISLE marker')
        names, source = item
        opened = {}
        unopened = UNOPENED.get(names[0])
        if isinstance(source, int):
            p = products[source]
            entry = {place: days_for(p, place) for place in FIELDS}
            src = f'FK{source}'
            if source in READY_TO_EAT:
                days = READY_TO_EAT[source]
                if days is None:
                    opened = {k: v for k, v in p.items() if k.startswith('Refrigerate_After_Opening')}
                    days = days_for(opened, 'fridge')
                assert isinstance(days, int) and days < entry['fridge'], (source, days)
                # Smoked fish: its 14 days are from packaging, open or not.
                if source != 167:
                    # Pastrami (40 days) is lunch meat like the others: their two weeks.
                    unopened = min(entry['fridge'], 14) if source == 665 else entry['fridge']
                entry['fridge'] = days
            opened = opened_days(p, entry)
            if unopened:
                opened['fridge'] = entry['fridge']
        elif isinstance(source, str):
            entry = {'fridge': HC[source]['fridge'], 'freezer': HC[source]['freezer'], 'pantry': None}
            src = f'HC:{source}'
        else:
            entry = dict(source)
            src = 'app'
        if names[0] in COLD:
            assert 'pantry' not in opened and entry.get('pantry') is None, names[0]
            entry['pantry'] = 1
        if names[0] in COOKED:
            assert entry['fridge'] is None and opened['pantry'], names[0]
            entry['fridge'] = days_for(products[COOKED[names[0]]], 'fridge')
        kept = []
        for n in names:
            key = norm(n)
            if key in seen:
                if seen[key] == src:
                    continue  # the same name twice in one entry ("egg", "eggs")
                raise SystemExit(f'duplicate name {n!r} ({seen[key]} and {src})')
            seen[key] = src
            kept.append(n)
        if names[0] in HC_OPENED:
            days = min(HC_OPENED[names[0]], opened.get('fridge', 999))
            assert days < entry['fridge'], (names[0], days)
            opened['fridge'] = days
        if names[0] in ('yogurt', 'kefir'):
            # A new one can't be given less time than one just opened: FoodKeeper's 7 days give way.
            entry['fridge'] = QC_OPENED[names[0]]
            opened.pop('fridge', None)
        if names[0] in QC_OPENED:
            assert 'fridge' not in opened and QC_OPENED[names[0]] <= entry['fridge'], names[0]
            opened['fridge'] = QC_OPENED[names[0]]
        foods.append({'names': kept, **{k: v for k, v in entry.items() if v is not None}, **({'opened': opened} if opened else {}), **({'unopened': unopened} if unopened else {}), **({'whole': True} if names[0] in WHOLE else {}), 'aisle': aisle, 'src': src})
    out = {
        'about': 'Generated by data/foodkeeper/build_shelf_life.py. Days per place; "never" = does not expire; '
                 'a missing place uses the category default.',
        'sourceSha256': hashlib.sha256(raw).hexdigest(),
        'categories': CATEGORY_DEFAULTS,
        'foods': foods,
    }
    for path in (OUT, COPY):
        path.write_text(json.dumps(out, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    print(f'{len(foods)} foods, {len(seen)} names → {OUT}')


if __name__ == '__main__':
    main()
