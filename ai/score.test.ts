import { describe, expect, it } from 'vitest'
import type { ProposedChange, ProposedItem } from '../supabase/functions/_shared/ai/normalize.ts'
import { ASK_MAX_CHARS, cookedMismatch, recipeMismatch, scoreAnswer, scorePhotos, scoreText } from './score.ts'

const change = (p: Partial<ProposedChange>): ProposedChange => ({
  action: 'add', itemId: null, candidateIds: [], name: 'x', canonicalName: 'x', category: 'other',
  quantity: null, unit: null, location: null, confidence: 0.9, question: null, unmatched: false, removedAs: null, openedDaysAgo: null, ...p,
})
const item = (p: Partial<ProposedItem>): ProposedItem => ({
  name: 'x', canonicalName: 'x', category: 'other', quantity: null, unit: null, location: 'fridge', confidence: 0.9,
  couldFreeze: false, question: null, choices: [], matchId: null, photo: 0, bought: false, ...p,
})

describe('typed update scoring', () => {
  it('passes when every expected change is proposed, in any order', () => {
    const r = scoreText(
      [{ action: 'remove', item: 'soup' }, { action: 'add', name: ['banana'], quantity: 3 }],
      [change({ action: 'add', name: 'Bananas', quantity: 3 }), change({ action: 'remove', itemId: 'soup' })],
    )
    expect(r).toEqual({ pass: true, problems: [] })
  })

  it('fails on a wrong item, a wrong place, a wrong amount or an extra change', () => {
    expect(scoreText([{ action: 'remove', item: 'milk' }], [change({ action: 'remove', itemId: 'eggs' })]).problems).toEqual([
      'item eggs, wanted milk',
    ])
    expect(scoreText([{ action: 'move', item: 'b', location: 'freezer' }], [change({ action: 'move', itemId: 'b', location: 'pantry' })]).pass).toBe(false)
    expect(scoreText([{ action: 'update', item: 'c', quantity: 200, unit: 'g' }], [change({ action: 'update', itemId: 'c', quantity: 200, unit: 'kg' })]).pass).toBe(false)
    expect(scoreText([{ action: 'remove', item: 'm' }], [change({ action: 'remove', itemId: 'm' }), change({ name: 'Bread' })]).problems).toEqual([
      'extra add “Bread”',
    ])
  })

  it('an ambiguous sentence must ask between exactly the matching items', () => {
    const want = [{ action: 'remove' as const, ask: ['c1', 'c2'] }]
    expect(scoreText(want, [change({ action: 'remove', candidateIds: ['c2', 'c1'] })]).pass).toBe(true)
    expect(scoreText(want, [change({ action: 'remove', itemId: 'c1' })]).pass).toBe(false)
  })

  it('a new item must not be merged into an existing one; names ignore accents and case', () => {
    expect(scoreText([{ action: 'add', name: ['pomme de terre'] }], [change({ name: 'Pommes de terre' })]).pass).toBe(true)
    expect(scoreText([{ action: 'add', name: ['creme'] }], [change({ name: 'Crème sure' })]).pass).toBe(true)
    expect(scoreText([{ action: 'add', name: ['chickpea'] }], [change({ name: 'Chickpeas', itemId: 'beans' })]).pass).toBe(false)
  })

  it('the household’s language is checked on the name shown, not the English key', () => {
    const want = [{ action: 'add' as const, name: ['chickpea'], shown: ['pois chiche'] }]
    expect(scoreText(want, [change({ name: 'Pois chiches', canonicalName: 'chickpea' })]).pass).toBe(true)
    expect(scoreText(want, [change({ name: 'Chickpeas', canonicalName: 'chickpea' })]).problems).toEqual([
      'name “Chickpeas”, wanted it in the household’s language: pois chiche',
    ])
  })
})

describe('tell the app scoring (2026-12-20)', () => {
  it('checks eaten or thrown out when the case says', () => {
    expect(scoreText([{ action: 'remove', item: 'c', as: 'thrown' }], [change({ action: 'remove', itemId: 'c', removedAs: 'used' })]).problems).toEqual([
      'removed as used, wanted thrown',
    ])
    expect(scoreText([{ action: 'remove', item: 'c' }], [change({ action: 'remove', itemId: 'c', removedAs: 'thrown' })]).pass).toBe(true)
  })

  it('a recipe only when asked, naming the dish, saved when asked', () => {
    expect(recipeMismatch(undefined, null)).toBeNull()
    expect(recipeMismatch(undefined, { dish: 'Soup', save: false })).toBe('extra recipe “Soup”')
    expect(recipeMismatch({ dish: ['butter chicken'] }, null)).toBe('missing recipe butter chicken')
    expect(recipeMismatch({ dish: ['butter chicken'], save: true }, { dish: 'Butter chicken like at the Indian restaurant', save: true })).toBeNull()
    expect(recipeMismatch({ dish: ['pâté chinois'] }, { dish: 'Pate chinois', save: true })).toBe('recipe save true, wanted false')
    expect(recipeMismatch({ dish: ['poutine'] }, { dish: 'Tacos', save: false })).toMatch(/^recipe “Tacos”/)
  })

  it('each cooked dish once, and no other', () => {
    expect(cookedMismatch(undefined, [])).toBeNull()
    expect(cookedMismatch([['potage aux carottes', 'carrot soup']], ['Potage aux carottes'])).toBeNull()
    expect(cookedMismatch([['potage aux carottes']], [])).toBe('missing cooked potage aux carottes')
    expect(cookedMismatch(undefined, ['Pizza'])).toBe('extra cooked “Pizza”')
  })
})

describe('photo scoring', () => {
  it('counts correct, flagged, wrong and missed items', () => {
    const s = scorePhotos(
      [{ name: ['milk', 'lait'] }, { name: ['chili'] }, { name: ['ketchup'] }, { name: ['butter'] }],
      [
        item({ name: 'Milk 2%' }),
        item({ name: 'Container', question: 'What is in it?', choices: ['Soup', 'Chili'] }),
        item({ name: 'Mustard', question: 'Is this mustard?' }),
        item({ name: 'Jam' }),
      ],
    )
    expect(s).toMatchObject({ correct: 1, flagged: 2, wrong: 1, missed: 2 })
    expect(s.score).toBeCloseTo(3 / 6)
  })

  it('groceries: a correct item in another place than expected is reported as misplaced, still correct', () => {
    const s = scorePhotos(
      [{ name: ['chicken'], location: 'freezer' }, { name: ['rice'], location: 'pantry' }],
      [item({ name: 'Chicken', location: 'fridge' }), item({ name: 'Rice', location: 'pantry' })],
    )
    expect(s).toMatchObject({ correct: 2, misplaced: 1 })
    expect(s.details).toContain('✓ Chicken (place fridge, wanted freezer)')
  })

  it('the same food found twice counts once', () => {
    const s = scorePhotos([{ name: ['apple'] }], [item({ name: 'Apples' }), item({ name: 'Red apple' })])
    expect(s).toMatchObject({ correct: 1, wrong: 1, missed: 0 })
  })

  it('pairs each item with the food it fits, not the first word that matches', () => {
    const s = scorePhotos(
      [{ name: ['trail mix', 'nut'] }, { name: ['peanut butter'] }],
      [item({ name: 'Peanut butter' }), item({ name: 'Trail mix' })],
    )
    expect(s).toMatchObject({ correct: 2, wrong: 0, missed: 0 })
  })

  it('reports the share of proposals that are right and the share of food found', () => {
    const s = scorePhotos(
      [{ name: ['milk'] }, { name: ['jam'] }, { name: ['egg'] }, { name: ['butter'] }],
      [item({ name: 'Milk' }), item({ name: 'Eggs' }), item({ name: 'Ketchup' })],
    )
    expect(s.precision).toBeCloseTo(2 / 3)
    expect(s.found).toBeCloseTo(2 / 4)
  })
})

describe('ask about the recipe', () => {
  it('passes an answer that names a wanted word, in the language, short and plain', () => {
    expect(scoreAnswer({ any: ['lait'] }, 'fr-CA', 'Oui : utilisez votre Lait 2 % avec un peu de beurre.')).toEqual([])
    expect(scoreAnswer({ any: ['milk'] }, 'en', 'Yes: use your Milk 2% with a little butter.')).toEqual([])
  })
  it('names each problem', () => {
    expect(scoreAnswer({ any: ['milk'], none: ['sour cream'] }, 'en', '**Use** the sour cream.')).toEqual(['names none of milk', 'says sour cream', 'Markdown'])
    expect(scoreAnswer({ any: ['milk'] }, 'fr-CA', 'Use the milk.')).toEqual(['not in fr-CA'])
    expect(scoreAnswer({ any: ['milk'] }, 'en', `Use the milk. ${'x'.repeat(ASK_MAX_CHARS)}`)[0]).toMatch(/too long/)
  })
  it('does not count a phrase that follows a negation (eval run 50635683215)', () => {
    const none = ['use the sour cream']
    expect(scoreAnswer({ any: ['milk'], none }, 'en', 'Use the milk with butter. Do not use the sour cream as it has expired.')).toEqual([])
    expect(scoreAnswer({ any: ['milk'], none }, 'en', "Use the milk; don’t use the sour cream.")).toEqual([])
    expect(scoreAnswer({ any: ['milk'], none }, 'en', 'Use the milk, or use the sour cream.')).toEqual(['says use the sour cream'])
  })
})
