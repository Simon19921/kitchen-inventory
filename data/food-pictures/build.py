#!/usr/bin/env python3
"""Food pictures (owner request 2026-12-20: "In this mock-up you have really nice images").

Downloads the 3D pictures of Microsoft Fluent Emoji (MIT licence,
https://github.com/microsoft/fluentui-emoji) listed below and saves them as 160 px WebP in
apps/web/src/assets/food3d/. Which food gets which picture is decided in
apps/web/src/lib/foodPictures.ts; every key used there must be listed here.

Run: python3 data/food-pictures/build.py   (needs Pillow; re-run after adding a picture)
"""
import io
import pathlib
import urllib.parse
import urllib.request

from PIL import Image

# Folder names in the Fluent Emoji repository (assets/<name>/3D/<snake_name>_3d.png).
PICTURES = [
    'Avocado', 'Bacon', 'Bagel', 'Baguette bread', 'Banana', 'Beans', 'Beer mug', 'Bell pepper',
    'Beverage box', 'Birthday cake', 'Blueberries', 'Bottle with popping cork', 'Bowl with spoon',
    'Bread', 'Broccoli', 'Brown mushroom', 'Bubble tea', 'Burrito', 'Butter', 'Candy', 'Canned food',
    'Carrot', 'Cheese wedge', 'Cherries', 'Chestnut', 'Chocolate bar', 'Coconut', 'Cooked rice',
    'Cookie', 'Crab', 'Croissant', 'Cucumber', 'Cup with straw', 'Cupcake', 'Curry rice', 'Custard',
    'Cut of meat', 'Doughnut', 'Dumpling', 'Ear of corn', 'Egg', 'Eggplant', 'Falafel', 'Fish',
    'Flatbread', 'Fondue', 'Fork and knife with plate', 'French fries', 'Fried shrimp', 'Garlic',
    'Ginger root', 'Glass of milk', 'Grapes', 'Green apple', 'Green salad', 'Hamburger', 'Herb',
    'Honey pot', 'Hot beverage', 'Hot dog', 'Hot pepper', 'Ice', 'Ice cream', 'Jar', 'Kiwi fruit',
    'Leafy green', 'Lemon', 'Lobster', 'Lollipop', 'Mango', 'Meat on bone', 'Melon', 'Olive', 'Onion',
    'Oyster', 'Pancakes', 'Pea pod', 'Peach', 'Peanuts', 'Pear', 'Pie', 'Pineapple', 'Pizza',
    'Popcorn', 'Pot of food', 'Potato', 'Poultry leg', 'Pretzel', 'Red apple', 'Rice cracker',
    'Roasted sweet potato', 'Salt', 'Sandwich', 'Sheaf of rice', 'Shortcake', 'Shrimp',
    'Soft ice cream', 'Spaghetti', 'Squid', 'Steaming bowl', 'Strawberry', 'Stuffed flatbread',
    'Sushi', 'Taco', 'Takeout box', 'Tamale', 'Tangerine', 'Teacup without handle', 'Tomato',
    'Tumbler glass', 'Waffle', 'Watermelon', 'Wine glass',
]

BASE = 'https://raw.githubusercontent.com/microsoft/fluentui-emoji/main/assets'
OUT = pathlib.Path(__file__).resolve().parents[2] / 'apps/web/src/assets/food3d'
SIZE = 160  # shown at up to 80 px wide (recipe cards), sharp on 2x screens


def key(name: str) -> str:
    return name.lower().replace(' ', '_').replace('-', '_')


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    total = 0
    for name in PICTURES:
        snake = key(name)
        url = f'{BASE}/{urllib.parse.quote(name)}/3D/{snake}_3d.png'
        with urllib.request.urlopen(url, timeout=30) as r:
            img = Image.open(io.BytesIO(r.read())).convert('RGBA')
        img = img.resize((SIZE, SIZE), Image.LANCZOS)
        path = OUT / f'{snake}.webp'
        img.save(path, 'WEBP', quality=82, method=6)
        total += path.stat().st_size
    # Chef Popote (2026-12-21): the Cook emoji has skin tones; the default one.
    with urllib.request.urlopen(f'{BASE}/Cook/Default/3D/cook_3d_default.png', timeout=30) as r:
        img = Image.open(io.BytesIO(r.read())).convert('RGBA').resize((SIZE, SIZE), Image.LANCZOS)
    img.save(OUT / 'chef.webp', 'WEBP', quality=82, method=6)
    print(f'{len(PICTURES)} pictures, {total // 1024} KB in {OUT}')


if __name__ == '__main__':
    main()
