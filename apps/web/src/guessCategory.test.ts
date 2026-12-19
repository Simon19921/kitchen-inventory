import { describe, expect, it } from 'vitest'
import table from './lib/shelfLife.data.json'
import { CATEGORY_FOODS, guessCategory } from './lib/guessCategory'

describe('the category of a food typed by hand', () => {
  it('every food listed is a first name in the shelf-life table', () => {
    const first = new Set(table.foods.map((f) => f.names[0]))
    expect(CATEGORY_FOODS.filter((n) => !first.has(n))).toEqual([])
  })

  it.each([
    ['Milk 2%', 'dairy'],
    ['Lait', 'dairy'],
    ['Eggs', 'eggs'],
    ['Œufs', 'eggs'],
    ['Ground beef', 'meat'],
    ['Saumon fumé', 'seafood'],
    ['Canned tuna', 'seafood'],
    ['Bananas', 'fruit'],
    ['Fraises', 'fruit'],
    ['Carrots', 'produce'],
    ['Brocoli', 'produce'],
    ['Banana bread', 'bakery'],
    ['Spaghetti', 'grains'],
    ['Riz basmati', 'grains'],
    ['Ketchup', 'condiments'],
    ['Lemon juice', 'condiments'],
    ['Orange juice', 'beverages'],
    ['Jus de pomme', 'beverages'],
    ['Frozen peas', 'frozen'],
    ['Petits pois surgelés', 'frozen'],
    ['Canned corn', 'canned'],
    ['Maïs en conserve', 'canned'],
    ['Chips', 'snacks'],
    ['Leftover lasagna', 'leftovers'],
    ['Ice cream', 'frozen'],
  ])('%s → %s', (name, category) => {
    expect(guessCategory(name)).toBe(category)
  })

  it('unknown or too short: no guess', () => {
    expect(guessCategory('Grandma’s thing')).toBeNull()
    expect(guessCategory('a')).toBeNull()
    expect(guessCategory('')).toBeNull()
  })
})
