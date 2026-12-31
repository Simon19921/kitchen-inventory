import { describe, expect, it } from 'vitest'
import { matchesSearch, unitLabel } from './lib/inventory'
import { addAmounts, fold } from './lib/proposals'
import { dishMatches } from './lib/recipes'
import { fakeItem } from './test/fakeServices'

describe('œ and oe are the same letters (owner report 2026-12-22)', () => {
  it('the inventory search finds "Œufs" from the first letters, and "Oeufs" from "œ"', () => {
    const eggs = fakeItem({ name: 'Œufs', canonicalName: 'egg' })
    for (const q of ['oeuf', 'Oeufs', 'o', 'oe', 'œuf', 'ŒUFS']) expect(matchesSearch(eggs, q), q).toBe(true)
    expect(matchesSearch(fakeItem({ name: 'Oeufs', canonicalName: null }), 'œuf')).toBe(true)
    expect(matchesSearch(fakeItem({ name: 'Bœuf haché', canonicalName: null }), 'boeuf hache')).toBe(true)
    const chicken = fakeItem({ name: 'Poitrines de poulet', canonicalName: 'chicken breast' })
    for (const q of ['poitrine poulet', 'poulet poitrine', 'chicken breasts']) expect(matchesSearch(chicken, q), q).toBe(true)
    // From the start of a word: "oeuf" is not in "Bœuf", nor "ham" in "Champignons" (review of 2026-12-30).
    for (const [name, q] of [['Bœuf haché', 'oeuf'], ['Champignons', 'ham'], ['Volaille', 'ail'], ['Rice', 'ice'], ['Graham crackers', 'ham']] as const)
      expect(matchesSearch(fakeItem({ name, canonicalName: null }), q), `${q} in ${name}`).toBe(false)
    expect(matchesSearch(fakeItem({ name: 'Jambon tranché', canonicalName: 'ham' }), 'ham')).toBe(true)
    expect(matchesSearch(fakeItem({ name: 'Œuf', canonicalName: null }), 'oeufs')).toBe(true)
    // Each word in one same name, never half in each.
    expect(matchesSearch(chicken, 'poulet breast')).toBe(false)
    expect(matchesSearch(fakeItem({ name: 'Lait', canonicalName: null }), 'oeuf')).toBe(false)
  })

  it('names and dishes compare the same in both spellings', () => {
    expect(fold('Œufs')).toBe(fold('oeufs'))
    expect(dishMatches('Bœuf braisé', 'boeuf braise')).toBe(true)
  })

  it('"Pâté" is not "Pâte" (dough) or "Pâtes" (pasta)', () => {
    expect(fold('Pâté')).not.toBe(fold('Pâte'))
    expect(fold('Pâtés')).not.toBe(fold('Pâtes'))
    expect(fold('PÂTÉ')).toBe(fold('pâté'))
    expect(fold('Pâtes')).toBe(fold('pates'))
  })
})

describe('search and units', () => {
  const found = (name: string, q: string) => matchesSearch(fakeItem({ name, canonicalName: null }), q)

  it('a word without its final s or x finds only that whole word', () => {
    expect(found('Poires', 'pois')).toBe(false)
    expect(found('Chocolat noir', 'noix')).toBe(false)
    expect(found('Petits pois', 'pois')).toBe(true)
    expect(found('Noix de Grenoble', 'noix')).toBe(true)
    // Typed in part, or in the plural of what is there.
    expect(found('Poisson', 'poiss')).toBe(true)
    expect(found('Gâteau', 'gateaux')).toBe(true)
  })

  it('an English plural finds the food, at every letter on the way', () => {
    for (const [name, plural] of [['Tomato', 'tomatoes'], ['Potato', 'potatoes'], ['Strawberry', 'strawberries'], ['Peach', 'peaches'], ['Sweet potato', 'potatoes sweet']]) {
      for (let i = 1; i <= plural.length; i++) expect(found(name, plural.slice(0, i)), `${name}: ${plural.slice(0, i)}`).toBe(true)
    }
  })

  it('"berries" finds every berry, at every letter on the way', () => {
    for (const name of ['Strawberry', 'Blueberry jam', 'Berry mix', 'Raspberries']) {
      for (let i = 1; i <= 'berries'.length; i++) expect(found(name, 'berries'.slice(0, i)), `${name}: ${'berries'.slice(0, i)}`).toBe(true)
    }
    expect(matchesSearch(fakeItem({ name: 'Fraises', canonicalName: 'strawberry' }), 'berries')).toBe(true)
    for (const [name, q] of [['Cherry', 'berries'], ['Beer', 'berries'], ['Poppy seeds', 'pies'], ['Radish', 'dishes'], ['Curry paste', 'berries']]) expect(found(name, q), `${name}: ${q}`).toBe(false)
  })

  it('no plural finds unrelated food', () => {
    for (const [name, q] of [['Poppy seeds', 'pie'], ['Candy', 'die'], ['Berry mix', 'rice'], ['Tomato', 'potatoes'], ['Toe', 'tomatoes'], ['Cherry', 'series'], ['Cooking oil', 'cookies'], ['Cooking oil', 'cookie'], ['Peach', 'peas'], ['Chocolat noir', 'noix'], ['Boeuf', 'oeufs']]) expect(found(name, q), `${name}: ${q}`).toBe(false)
    for (const [name, q] of [['Cookie', 'cookies'], ['Cookies', 'cookie'], ['Pea soup', 'peas'], ['Œuf', 'oeufs'], ['Pêche', 'pêches'], ['Gâteau', 'gâteaux']]) expect(found(name, q), `${name}: ${q}`).toBe(true)
  })

  it('a straight apostrophe finds a typographic one, and the other way', () => {
    expect(found('Huile d’olive', "d'olive")).toBe(true)
    expect(found("Huile d'olive", 'd’olive')).toBe(true)
  })

  it('a count unit adds up however it is written; other containers and weights don’t', () => {
    const add = (a: string, b: string) => addAmounts({ quantity: 1, unit: a }, { quantity: 2, unit: b })?.quantity ?? null
    for (const [a, b] of [['can', 'cans'], ['cans', 'boîtes'], ['can', 'conserves'], ['pc', 'pièces'], ['pcs', 'unités'], ['pack', 'paquets'], ['jar', 'pots']]) expect(add(a, b), `${a} ${b}`).toBe(3)
    for (const [a, b] of [['can', 'bag'], ['can', 'box'], ['jar', 'tub'], ['lb', 'g']]) expect(add(a, b), `${a} ${b}`).toBeNull()
  })

  it('English is plural above 1, French from 2', () => {
    expect(unitLabel('bag', 1.5, 'en')).toBe('bags')
    expect(unitLabel('bag', 1, 'en')).toBe('bag')
    expect(unitLabel('bag', 1.5, 'fr-CA')).toBe('sac')
    expect(unitLabel('bag', 2, 'fr-CA')).toBe('sacs')
  })
})
