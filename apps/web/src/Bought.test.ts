import { describe, expect, it } from 'vitest'
import { boughtLines } from './lib/bought'
import type { ShoppingItem } from './services/types'

const line = (name: string, checked = false): ShoppingItem => ({ id: name, name, quantity: null, recipeTitle: null, checked, createdAt: '2026-12-18T00:00:00Z' })

describe('list lines covered by bought food', () => {
  const list = [line('Milk'), line('Lait 2 % 4 L'), line('Eggs (dozen)'), line('Cream cheese'), line('Œufs'), line('Beurre d’arachide'), line('Apples', true), line('2 L')]
  const names = (bought: { name: string; canonicalName?: string }[]) => boughtLines(list, bought).map((l) => l.name)

  it('every word of the line, amounts aside, is in the bought name (or its English name)', () => {
    expect(names([{ name: 'Milk 2%' }])).toEqual(['Milk'])
    expect(names([{ name: 'Lait 2 %', canonicalName: 'milk' }])).toEqual(['Milk', 'Lait 2 % 4 L'])
    expect(names([{ name: 'Large eggs' }])).toEqual(['Eggs (dozen)'])
    expect(names([{ name: 'Oeufs' }])).toEqual(['Œufs'])
    expect(names([{ name: 'Beurre d’arachide crémeux' }])).toEqual(['Beurre d’arachide'])
  })

  it('never a more precise line, a ticked one, or a line with no food word', () => {
    expect(names([{ name: 'Cheese' }])).toEqual([])
    expect(names([{ name: 'Apples' }])).toEqual([])
    expect(names([{ name: 'Soda', canonicalName: 'soda' }])).toEqual([])
  })
})

describe('a food named inside another product', () => {
  const ticked = (lines: string[], name: string, canonicalName?: string) => boughtLines(lines.map((n) => line(n)), [{ name, canonicalName }]).map((l) => l.name)

  it.each([
    ['Tomates', 'Sauce aux tomates', 'tomato sauce'],
    ['Tomatoes', 'Sauce aux tomates', 'tomato sauce'],
    ['Tomates', 'Pot de sauce aux tomates', undefined],
    ['Tomates', 'Pâte de tomates', 'tomato paste'],
    ['Poulet', 'Nouilles saveur poulet', 'chicken noodles'],
    ['Chicken', 'Nouilles saveur poulet', 'chicken noodles'],
    ['Chicken', 'Chicken flavoured noodles', undefined],
    ['Chicken', 'Chicken flavored noodles', undefined],
    ['Chicken', 'Noodles with chicken', undefined],
    ['Poulet', 'Soupe au poulet', 'chicken soup'],
    ['Coco', 'Lait de coco', 'coconut milk'],
    ['Pêches', 'Thé glacé aux pêches', 'peach iced tea'],
    ['Peach', 'Thé glacé aux pêches', 'peach iced tea'],
    ['Olives', 'Huile d’olive', 'olive oil'],
    ['Vanille', 'Yogourt à la vanille', 'vanilla yogurt'],
    ['Orange', 'Jus d’orange', 'orange juice'],
    ['Beurre', 'Beurre d’érable', 'maple butter'],
    ['Butter', 'Beurre d’érable', 'maple butter'],
    ['Beurre', 'Beurre d’érable', 'butter'],
    ['Butter', 'Maple butter', undefined],
    ['Fraises', 'Barres aux fraises', 'strawberry bars'],
    ['Riz', 'Galettes de riz', 'rice cakes'],
    ['Pommes', 'Croustade aux pommes', 'apple crisp'],
    ['Pommes', 'Purée de pommes', 'applesauce'],
    ['Poulet', 'Croquettes de poulet', 'chicken nuggets'],
    ['Citron', 'Limonade au citron', 'lemonade'],
    ['Tofu', 'Dessert de tofu', 'tofu dessert'],
    ['Ail', 'Trempette à l’ail', 'garlic dip'],
  ])('“%s” stays to buy after “%s” (%s)', (wanted, name, canonicalName) => {
    expect(ticked([wanted], name, canonicalName)).toEqual([])
  })

  it.each([
    ['Poulet', 'Poitrines de poulet', 'chicken breast'],
    ['Poulet', 'Cuisses de poulet', 'chicken thigh'],
    ['Saumon', 'Filet de saumon', 'salmon'],
    ['Ail', 'Gousses d’ail', 'garlic'],
    ['Carottes', 'Sac de carottes', 'carrot'],
    ['Tomates', 'Boîte de tomates', 'canned tomato'],
    ['Fromage', 'Fromage de chèvre', 'goat cheese'],
    ['Jus', 'Jus d’orange', 'orange juice'],
    ['Pain', 'Pain de blé entier', 'bread'],
    ['Lait', 'Lait 2 %', 'milk'],
    ['Sirop', 'Sirop d’érable', 'maple syrup'],
    ['Beurre d’érable', 'Beurre d’érable', 'maple butter'],
    ['Maple butter', 'Maple butter', undefined],
    ['Sauce aux tomates', 'Sauce aux tomates', 'tomato sauce'],
    ['Lait de coco', 'Lait de coco', 'coconut milk'],
    ['Pommes de terre', 'Pommes de terre', 'potato'],
    ['Pommes de terre', 'Sac de pommes de terre', 'potato'],
    ['Noodles', 'Chicken flavoured noodles', undefined],
    ['Yogurt', 'Vanilla flavoured yogurt', undefined],
    ['Savon', 'Savon à vaisselle', 'dish soap'],
    ['Thon', 'Conserve de thon', 'canned tuna'],
    ['Saumon', 'Conserves de saumon', 'canned salmon'],
    ['Sardines', 'Conserve de sardines', 'canned sardines'],
    ['Chèvre', 'Fromage de chèvre', 'goat cheese'],
    ['Parmesan', 'Fromage de type parmesan', 'parmesan'],
    ['Cajous', 'Noix de cajou', 'cashew'],
    ['Pacanes', 'Noix de pacanes', 'pecan'],
    ['Coco', 'Noix de coco', 'coconut'],
    ['Fromage', 'Tranches de fromage', 'cheese slices'],
    ['Fromage', 'Fromage en tranches', 'sliced cheese'],
    ['Galettes de riz', 'Galettes de riz', 'rice cakes'],
    ['Barres', 'Barres tendres', 'granola bars'],
    ['Chocolat', 'Barre de chocolat aux amandes', 'chocolate bar'],
    ['Beurre', 'Barre de beurre', 'butter'],
    ['Boeuf haché', 'Galettes de boeuf haché', 'beef patties'],
    ['Purée de pommes', 'Purée de pommes', 'applesauce'],
  ])('“%s” is ticked by “%s” (%s)', (wanted, name, canonicalName) => {
    expect(ticked([wanted], name, canonicalName)).toEqual([wanted])
  })

  it.each([
    ['Boulettes', 'Boulettes au fromage'], ['Boulettes', 'Boulettes de tofu'], ['Boulettes', 'Boulettes de viande cuites'], ['Meatballs', 'Meatballs with gravy'], ['Dindon', 'Boulettes de dindon'], ['Dinde', 'Boulettes de dinde'], ['Boulettes', 'Boulettes de porc'],
  ])('"%s" is ticked by "%s"', (l, b) => {
    expect(boughtLines([line(l)], [{ name: b }])).toHaveLength(1)
  })

  it('patties tick "Burgers" and fresh ravioli "Raviolis"; a sandwich does not tick its ham', () => {
    const ticks = (l: string, b: string) => boughtLines([line(l)], [{ name: b }]).length === 1
    expect([ticks('Burgers', 'Burgers de bœuf'), ticks('Burgers', 'Veggie burgers'), ticks('Burgers', 'Turkey burgers'), ticks('Burgers', 'Turkey burger patties'), ticks('Burgers', 'Burgers d’agneau'), ticks('Hamburgers', 'Hamburger patties'), ticks('Raviolis', 'Raviolis frais'), ticks('Sandwich', 'Sandwich au poulet'), ticks('Relish', 'Burger relish')]).toEqual(Array(9).fill(true))
    expect([ticks('Jambon', 'Sandwich au jambon'), ticks('Macaroni', 'Macaroni au fromage')]).toEqual([false, false])
  })
})

describe('a bought food that counts only under its own name', () => {
  it('ticks its own line, not a shorter one', () => {
    const list = ['Pain', 'Pain fesse'].map((name) => ({ id: name, name, quantity: null, recipeTitle: null, checked: false, createdAt: '' }))
    const ticked = (exact: string[]) => boughtLines(list, [{ name: 'Pain fesse' }], exact).map((l) => l.name)
    expect(ticked([])).toEqual(['Pain', 'Pain fesse'])
    expect(ticked(['Pain fesse'])).toEqual(['Pain fesse'])
  })

  it('a line that writes the amount in the name is still its own', () => {
    const ticks = (asked: string, food: string) =>
      boughtLines([{ id: '1', name: asked, quantity: null, recipeTitle: null, checked: false, createdAt: '' }], [{ name: food }], [food]).length > 0
    for (const asked of ['2 pains fesse', 'Pain fesse 1 paquet', '2 paquets de pain fesse', '1,5 kg pain fesse']) expect([asked, ticks(asked, 'Pain fesse')]).toEqual([asked, true])
    expect([ticks('2 pains', 'Pain fesse'), ticks('Lait', 'Lait 2 %'), ticks('2 L de lait', 'Lait 2 %')]).toEqual([false, false, false])
    expect([ticks('Lait 2 %', 'Lait 2 %'), ticks('4 L lait 2 %', 'Lait 2 %')]).toEqual([true, true])
  })
})
