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
