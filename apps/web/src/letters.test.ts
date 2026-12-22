import { describe, expect, it } from 'vitest'
import { matchesSearch } from './lib/inventory'
import { fold } from './lib/proposals'
import { dishMatches } from './lib/recipes'
import { fakeItem } from './test/fakeServices'

describe('œ and oe are the same letters (owner report 2026-12-22)', () => {
  it('the inventory search finds "Œufs" from the first letters, and "Oeufs" from "œ"', () => {
    const eggs = fakeItem({ name: 'Œufs', canonicalName: 'egg' })
    for (const q of ['oeuf', 'Oeufs', 'o', 'oe', 'œuf', 'ŒUFS']) expect(matchesSearch(eggs, q), q).toBe(true)
    expect(matchesSearch(fakeItem({ name: 'Oeufs', canonicalName: null }), 'œuf')).toBe(true)
    expect(matchesSearch(fakeItem({ name: 'Bœuf haché', canonicalName: null }), 'boeuf hache')).toBe(true)
    expect(matchesSearch(fakeItem({ name: 'Lait', canonicalName: null }), 'oeuf')).toBe(false)
  })

  it('names and dishes compare the same in both spellings', () => {
    expect(fold('Œufs')).toBe(fold('oeufs'))
    expect(dishMatches('Bœuf braisé', 'boeuf braise')).toBe(true)
  })
})
