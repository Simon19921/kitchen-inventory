#!/usr/bin/env python3
"""Builds the app's table of average food prices (apps/web/src/lib/typicalPrices.data.json),
used only to estimate the money saved on Home when the phone knows no price for a food.

Source: Statistics Canada, Table 18-10-0245-01 "Monthly average retail prices for selected
products", Québec, latest month. Open Licence (https://www.statcan.gc.ca/en/terms-conditions/open-licence):
free to use and adapt, naming the source. This does not constitute an endorsement by Statistics
Canada of this product.

FOODS below is ours: the names that mean each product in English and French, the app's categories
it may have (so "chicken broth" is never priced as chicken), and, where it helps, the usual weight
in grams of one piece ("3 onions") or of one package ("1 pack" of ground beef).

Run: python3 data/typical-prices/build_typical_prices.py [18100245-eng.zip]   (no dependencies;
downloads the table when no file is given). Once or twice a year is enough.
"""
import csv
import io
import json
import pathlib
import re
import sys
import urllib.request
import zipfile

URL = 'https://www150.statcan.gc.ca/n1/tbl/csv/18100245-eng.zip'
OUT = pathlib.Path(__file__).resolve().parents[2] / 'apps/web/src/lib/typicalPrices.data.json'

MEAT = 'meat frozen'
FISH = 'seafood frozen'
VEG = 'produce'
FRUIT = 'fruit produce'
DRY = 'grains canned other'
# Statistics Canada's product: (names, categories, grams of one piece, grams of one package)
FOODS = {
    'Beef stewing cuts, per kilogram': ('beef|boeuf|stewing beef|stew beef|boeuf a ragout|cubes de boeuf|beef roast|roti de boeuf', MEAT, None, 700),
    'Beef striploin cuts, per kilogram': ('steak|striploin|contre filet|bifteck', MEAT, 250, 500),
    'Beef top sirloin cuts, per kilogram': ('sirloin|surlonge', MEAT, 250, 500),
    'Beef rib cuts, per kilogram': ('rib eye|ribeye|rib steak|faux filet|entrecote', MEAT, 300, 600),
    'Ground beef, per kilogram': ('ground beef|minced beef|boeuf hache|steak hache', MEAT, None, 450),
    'Pork loin cuts, per kilogram': ('pork|porc|pork loin|longe de porc|pork chop|cotelette de porc|cote de porc|filet de porc|pork tenderloin', MEAT, 180, 600),
    'Pork rib cuts, per kilogram': ('ribs|spare ribs|pork ribs|cote levee', MEAT, None, 1000),
    'Pork shoulder cuts, per kilogram': ('pork shoulder|pulled pork|epaule de porc|roti de porc', MEAT, None, 1500),
    'Whole chicken, per kilogram': ('chicken|poulet|whole chicken|poulet entier', 'meat', 1500, 1500),
    'Chicken breasts, per kilogram': ('chicken breast|poitrine de poulet|blanc de poulet', MEAT, 220, 650),
    'Chicken thigh, per kilogram': ('chicken thigh|haut de cuisse|cuisse de poulet', MEAT, 130, 700),
    'Chicken drumsticks, per kilogram': ('drumstick|chicken drumstick|pilon de poulet|pilon', MEAT, 110, 900),
    'Bacon, 500 grams': ('bacon', MEAT, None, None),
    'Wieners, 400 grams': ('wiener|hot dog|hot dog sausage|saucisse a hot dog|saucisse fumee', MEAT, None, None),
    'Salmon, per kilogram': ('salmon|saumon|salmon fillet|filet de saumon', FISH, 170, 400),
    'Shrimp, 300 grams': ('shrimp|crevette', FISH, None, None),
    'Canned salmon, 213 grams': ('salmon|saumon|canned salmon|saumon en conserve', 'canned', None, None),
    'Canned tuna, 170 grams': ('tuna|thon|canned tuna|thon en conserve', 'canned seafood', None, None),
    'Meatless burgers, 226 grams': ('veggie burger|meatless burger|burger vegetarien|vegetarian burger|burger vege', 'meat frozen other', 113, None),
    'Milk, 2 litres': ('milk|lait', 'dairy', None, None),
    'Soy milk, 1.89 litres': ('soy milk|soy beverage|boisson de soya|lait de soya', 'dairy beverages', None, None),
    'Nut milk, 1.89 litres': ('almond milk|almond beverage|boisson d amande|lait d amande|oat milk|oat beverage|boisson d avoine|lait d avoine', 'dairy beverages', None, None),
    'Cream, 1 litre': ('cream|creme|heavy cream|creme 35|creme a cuisson|coffee cream', 'dairy', None, 473),
    'Butter, 454 grams': ('butter|beurre', 'dairy', None, None),
    'Margarine, 907 grams': ('margarine|becel', 'dairy condiments', None, None),
    'Block cheese, 500 grams': ('cheese|fromage|cheddar|mozzarella|gouda|swiss cheese|fromage suisse|marble cheese|fromage marbre', 'dairy', None, None),
    'Yogurt, 500 grams': ('yogurt|yoghurt|yogourt|yaourt', 'dairy', 100, None),
    'Eggs, 1 dozen': ('egg|eggs|oeuf', 'eggs dairy', None, None),
    'Apples, per kilogram': ('apple|pomme', FRUIT, 180, 1360),
    'Oranges, per kilogram': ('orange', FRUIT, 180, 1360),
    'Bananas, per kilogram': ('banana|banane', FRUIT, 150, 900),
    'Pears, per kilogram': ('pear|poire', FRUIT, 180, 900),
    'Lemons, unit': ('lemon|citron', FRUIT, 100, None),
    'Limes, unit': ('lime', FRUIT, 70, None),
    'Grapes, per kilogram': ('grape|raisin frais|raisin rouge|raisin vert', FRUIT, None, 900),
    'Cantaloupe, unit': ('cantaloupe|cantaloup|melon', FRUIT, 1300, None),
    'Strawberries, 454 grams': ('strawberry|strawberries|fraise', FRUIT, None, None),
    'Avocado, unit': ('avocado|avocat', 'produce fruit', 200, None),
    'Potatoes, 4.54 kilograms': ('potato|potatoes|patate|pomme de terre', VEG, 200, None),
    'Sweet potatoes, per kilogram': ('sweet potato|sweet potatoes|patate douce', VEG, 250, 1000),
    'Tomatoes, per kilogram': ('tomato|tomatoes|tomate', 'produce fruit', 120, 500),
    'Cabbage, per kilogram': ('cabbage|chou', VEG, 1200, 1200),
    'Carrots, 1.36 kilograms': ('carrot|carotte', VEG, 70, None),
    'Onions, 1.36 kilograms': ('onion|oignon', VEG, 150, None),
    'Celery, unit': ('celery|celeri', VEG, 600, None),
    'Cucumber, unit': ('cucumber|concombre', VEG, 300, None),
    'Mushrooms, 227 grams': ('mushroom|champignon', VEG, None, None),
    'Iceberg lettuce, unit': ('lettuce|laitue|iceberg', VEG, 600, None),
    'Romaine lettuce, unit': ('romaine|romaine lettuce|laitue romaine', VEG, 500, None),
    'Broccoli, unit': ('broccoli|brocoli', VEG, 400, None),
    'Peppers, per kilogram': ('bell pepper|red pepper|green pepper|yellow pepper|orange pepper|poivron', VEG, 180, 700),
    'Squash, per kilogram': ('squash|courge|zucchini|courgette', VEG, 250, 1000),
    'Salad greens, 142 grams': ('salad|salade|spinach|epinard|arugula|roquette|spring mix|mesclun|salad greens', VEG, None, None),
    'Frozen french fried potatoes, 750 grams': ('fries|french fries|frite', 'frozen', None, None),
    'Frozen green beans, 750 grams': ('green bean|haricot vert', 'frozen', None, None),
    'Frozen broccoli, 500 grams': ('broccoli|brocoli', 'frozen', None, None),
    'Frozen corn, 750 grams': ('corn|mais', 'frozen', None, None),
    'Frozen mixed vegetables, 750 grams': ('vegetable|mixed vegetables|legume|macedoine', 'frozen', None, None),
    'Frozen peas, 750 grams': ('pea|peas|pois|petit pois', 'frozen', None, None),
    'Frozen pizza, 390 grams': ('pizza', 'frozen', 390, None),
    'Frozen spinach, 300 grams': ('spinach|epinard', 'frozen', None, None),
    'Frozen strawberries, 600 grams': ('strawberry|strawberries|fraise|berries|petit fruit|blueberry|blueberries|bleuet|framboise|raspberry|raspberries', 'frozen', None, None),
    'White bread, 675 grams': ('bread|pain|toast', 'bakery', None, None),
    'Flatbread and pita, 500 grams': ('pita|tortilla|naan|flatbread|wrap', 'bakery grains', None, None),
    'Crackers and crisp breads, 200 grams': ('cracker|craquelin|biscotte', 'snacks bakery grains', None, None),
    'Cookies and sweet biscuits, 300 grams': ('cookie|biscuit', 'snacks bakery', None, None),
    'Dry or fresh pasta, 500 grams': ('pasta|pate|spaghetti|macaroni|penne|fettuccine|linguine|rotini|fusilli|lasagna noodle', DRY, None, None),
    'Brown rice, 900 grams': ('brown rice|riz brun', DRY, None, None),
    'White rice, 2 kilograms': ('rice|riz|basmati|jasmine rice|riz au jasmin', DRY, None, None),
    'Cereal, 400 grams': ('cereal|cereale|granola|corn flakes', 'grains snacks other', None, None),
    'Wheat flour, 2.5 kilograms': ('flour|farine', 'grains other', None, None),
    'White sugar, 2 kilograms': ('sugar|sucre', 'grains condiments other', None, None),
    'Apple juice, 2 litres': ('apple juice|jus de pomme', 'beverages', None, None),
    'Orange juice, 2 litres': ('juice|jus|orange juice|jus d orange', 'beverages', None, None),
    'Roasted or ground coffee, 340 grams': ('coffee|cafe', 'beverages other', None, None),
    'Tea (20 bags)': ('tea|the', 'beverages other', None, None),
    'Ketchup, 1 litre': ('ketchup', 'condiments', None, None),
    'Canola oil, 3 litres': ('oil|huile|canola oil|huile de canola|vegetable oil|huile vegetale', 'condiments other', None, None),
    'Olive oil, 1 litre': ('olive oil|huile d olive', 'condiments other', None, None),
    'Peanut butter, 1 kilogram': ('peanut butter|beurre d arachide|beurre de peanut', 'condiments snacks other', None, None),
    'Mayonnaise, 890 millilitres': ('mayonnaise|mayo', 'condiments', None, None),
    'Canned baked beans, 398 millilitres': ('baked beans|feve au lard|beans in tomato sauce', 'canned', None, None),
    'Canned tomatoes, 796 millilitres': ('tomato|tomatoes|tomate|diced tomatoes|tomate en des', 'canned', None, None),
    'Canned soup, 284 millilitres': ('soup|soupe', 'canned', None, None),
    'Canned beans and lentils, 540 millilitres': ('bean|beans|chickpea|pois chiche|haricot|lentil|lentille|legumineuse', 'canned', None, None),
    'Canned corn, 341 millilitres': ('corn|mais', 'canned', None, None),
    'Canned peach, 398 millilitres': ('peach|peaches|peche', 'canned', None, None),
    'Canned pear, 398 millilitres': ('pear|poire', 'canned', None, None),
    'Dried lentils, 900 grams': ('lentil|lentille', 'grains other', None, None),
    'Dry beans and legumes, 900 grams': ('dry beans|dried beans|haricot sec|legumineuse|chickpea|pois chiche', 'grains other', None, None),
    'Tofu, 350 grams': ('tofu', 'produce dairy meat other', None, None),
    'Hummus, 227 grams': ('hummus|houmous', 'condiments snacks dairy produce other', None, None),
    'Salsa, 418 millilitres': ('salsa', 'condiments canned', None, None),
    'Pasta sauce, 650 millilitres': ('pasta sauce|spaghetti sauce|tomato sauce|sauce tomate|sauce pour pate|sauce a spaghetti|marinara', 'condiments canned', None, None),
    'Salad dressing, 475 millilitres': ('dressing|salad dressing|vinaigrette', 'condiments', None, None),
    'Almonds, 200 grams': ('almond|amande', 'snacks other', None, None),
    'Peanuts, 450 grams': ('peanut|arachide', 'snacks other', None, None),
    'Sunflower seeds, 400 grams': ('sunflower seed|graine de tournesol', 'snacks grains other', None, None),
}

SIZE = re.compile(r'(?:, | \()(per kilogram|unit|1 dozen|[\d.]+ (?:grams|kilograms?|litres?|millilitres|bags))\)?$')


def size_of(product: str) -> str:
    text = SIZE.search(product).group(1)
    fixed = {'per kilogram': '1 kg', 'unit': '1', '1 dozen': '12'}
    if text in fixed:
        return fixed[text]
    n, unit = text.split(' ')
    unit = {'grams': 'g', 'kilogram': 'kg', 'kilograms': 'kg', 'litre': 'L', 'litres': 'L', 'millilitres': 'mL', 'bags': ''}[unit]
    return f'{n} {unit}'.strip()


def main():
    raw = pathlib.Path(sys.argv[1]).read_bytes() if len(sys.argv) > 1 else urllib.request.urlopen(URL, timeout=120).read()
    with zipfile.ZipFile(io.BytesIO(raw)) as z, z.open('18100245.csv') as f:
        rows = [r for r in csv.DictReader(io.TextIOWrapper(f, 'utf-8-sig')) if r['GEO'] == 'Quebec']
    month = max(r['REF_DATE'] for r in rows)
    price = {r['Products'].strip(): float(r['VALUE']) for r in rows if r['REF_DATE'] == month and r['VALUE']}
    foods = []
    for product, (names, categories, piece, pack) in FOODS.items():
        if product not in price:
            sys.exit(f'{product}: no price for {month}')
        food = {'names': names.split('|'), 'categories': categories.split(' '), 'price': price[product], 'size': size_of(product)}
        if piece:
            food['piece'] = piece
        if pack:
            food['pack'] = pack
        foods.append(food)
    body = ',\n'.join('    ' + json.dumps(f, ensure_ascii=False) for f in foods)
    OUT.write_text(f'{{\n  "month": "{month}",\n  "foods": [\n{body}\n  ]\n}}\n', encoding='utf-8')
    print(f'{len(foods)} foods, {month} -> {OUT}')


main()
