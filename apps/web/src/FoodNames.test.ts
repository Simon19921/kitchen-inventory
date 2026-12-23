import { describe, expect, it } from 'vitest'
import { shelfLifeDays } from './lib/shelfLife'
import { guessCategory } from './lib/guessCategory'
import { matchProduct } from './lib/grocerypulse'
import { pictureFor } from './lib/foodPictures'

const fridge = (name: string) => shelfLifeDays({ name, category: guessCategory(name) ?? 'other' }, 'fridge')

describe('food names (2026-12-23)', () => {
  it('pâté is not pasta: days, category, price and picture', () => {
    for (const n of ['pâté', 'Pâtés', 'pâté de campagne', 'liver pate', 'Cretons', 'terrine']) {
      expect([n, fridge(n), guessCategory(n)]).toEqual([n, 5, 'meat'])
      expect(pictureFor(n)).not.toBe('spaghetti')
    }
    expect(pictureFor('pâté')).toBe('bacon')
    expect(matchProduct('pâté')).toBeNull()
    for (const [n, category] of [['pâtes', 'grains'], ['Pates', 'grains'], ['pâtes au fromage', 'leftovers']]) {
      expect(guessCategory(n)).toBe(category)
      expect(pictureFor(n)).not.toBe('bacon')
    }
    expect(matchProduct('pâtes')).not.toBeNull()
    expect(pictureFor('pâté chinois')).toBe('pie')
  })

  it('dishes from here keep the week cooked dishes do', () => {
    for (const n of ['tourtière', 'pâté à la viande', 'pâté chinois', 'PATE CHINOIS', 'cipaille', 'pain de viande', 'meatloaf', 'chicken pot pie', 'sauce à la viande'])
      expect([n, fridge(n), guessCategory(n)]).toEqual([n, 7, 'leftovers'])
  })

  it('food that keeps less than its main word', () => {
    expect(fridge('fromage de tête')).toBe(5)
    expect(fridge('sushi')).toBe(1)
    expect(fridge('tartare de bœuf')).toBe(1)
    expect(fridge('foie de veau')).toBe(1)
    expect(fridge('œufs cuits')).toBe(7)
    expect(fridge('macaroni salad')).toBe(3)
    expect(fridge('riz au lait')).toBe(5)
    expect(fridge('huile à l’ail')).toBe(7)
  })

  it('French names the food first: what comes after "de" or "au" is the flavour', () => {
    const same = (a: string, b: string) => expect([a, fridge(a), guessCategory(a)]).toEqual([a, fridge(b), guessCategory(b)])
    same('confiture de fraises', 'confiture')
    same('muffins aux bleuets', 'muffins')
    same('yogourt aux fraises', 'yogourt')
    same('chocolat au lait', 'chocolat')
    same('soupe aux pois', 'soupe')
    same('vinaigre de riz', 'vinaigre')
    same('huile de maïs', 'huile')
  })

  it('except before meat or fish, which keeps the least', () => {
    expect(fridge('riz au poulet')).toBe(fridge('poulet'))
    expect(fridge('ragoût de bœuf')).toBe(fridge('bœuf'))
    expect(fridge('filet de saumon')).toBe(fridge('saumon'))
    expect(guessCategory('pâte à crêpes')).not.toBe('grains')
  })
})
