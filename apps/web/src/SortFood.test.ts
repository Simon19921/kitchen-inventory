// The order of the food lists (owner request 2026-12-22).
import { expect, it } from 'vitest'
import { byAisle, pickedAisles, AISLES } from './lib/aisles'
import { sortFood } from './lib/inventory'
import { fakeItem } from './test/fakeServices'

const today = new Date(2026, 11, 22)

it('what expires soon comes first, soonest at the top; everything else goes by name', () => {
  const food = (name: string, expiresOn: string | null) => fakeItem({ id: name, name, expiresOn })
  const list = [food('Yogurt', '2027-01-02'), food('œufs', '2027-01-20'), food('Ham', '2026-12-25'), food('Épinards', null), food('Milk', '2026-12-20'), food('Farine', '2027-06-01'), food('Apples', '2026-12-26'), food('Beef', '2026-12-23')]
  expect(sortFood(list, 'fr-CA', today).map((i) => i.name)).toEqual(['Milk', 'Beef', 'Ham', 'Apples', 'Épinards', 'Farine', 'œufs', 'Yogurt'])
})

it('the shopping list goes by name in each aisle', () => {
  const lines = ['Pommes', 'Ail', 'Lait', 'Épinards', 'Beurre'].map((name) => ({ name }))
  expect(byAisle(lines, AISLES, pickedAisles([])).map((g) => g.list.map((l) => l.name))).toEqual([['Ail', 'Épinards', 'Pommes'], ['Beurre', 'Lait']])
})
