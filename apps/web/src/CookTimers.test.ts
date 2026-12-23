import { describe, expect, it } from 'vitest'
import { clock, ingredientsIn, timersIn } from './lib/cookTimers'

describe('times in a step', () => {
  it('finds minutes, hours and seconds in English and French; a range starts low', () => {
    const s = (step: string) => timersIn(step).map((x) => [x.seconds, x.label])
    expect(s('Simmer 20 minutes.')).toEqual([[1200, '20 min']])
    expect(s('Bake 25 to 30 min, then rest 5 min.')).toEqual([[1500, '25 min'], [300, '5 min']])
    expect(s('Laisser mijoter 1 h 30.')).toEqual([[5400, '1 h 30']])
    expect(s('Cuire 2 heures à 160 °C.')).toEqual([[7200, '2 h']])
    expect(s('Fouetter 30 secondes')).toEqual([[30, '30 s']])
    expect(s('Cuire 1,5 h')).toEqual([[5400, '1 h 30']])
    expect(s('Ajouter 3 cuillères à soupe de beurre et 500 g de poulet.')).toEqual([])
    expect(s('Cut in 2 cm pieces; preheat to 200 °C.')).toEqual([])
    expect(s('Simmer 20 min. Stir. Simmer 20 min more.')).toEqual([[1200, '20 min']])
  })

  it('"and 30 minutes" and "and a half" are part of the same time', () => {
    const s = (step: string) => timersIn(step).map((x) => x.seconds)
    for (const step of ['Bake 1 hour and 30 minutes.', 'Cuire 1 heure et 30 minutes.', 'Cuire 1 heure et demie.', 'Cuire une heure et demie.', 'Simmer an hour and a half.', 'Simmer 1 hour and a half.']) {
      expect(s(step), step).toEqual([5400])
    }
    expect(s('Simmer 10 minutes and bake 20 minutes')).toEqual([600, 1200])
    expect(s('Cook 2 hours and 10 minutes')).toEqual([7800])
  })

  it('shows a countdown as a clock', () => {
    expect(clock(1200)).toBe('20:00')
    expect(clock(59.2)).toBe('1:00')
    expect(clock(3725)).toBe('1:02:05')
    expect(clock(-3)).toBe('0:00')
  })

  it('finds the ingredients a step mentions, plurals and accents ignored', () => {
    const list = [{ name: 'Chicken thighs' }, { name: 'Oignon' }, { name: 'Salt' }, { name: 'Pommes de terre' }]
    expect(ingredientsIn('Brown the thigh pieces with the onion.', list).map((g) => g.name)).toEqual(['Chicken thighs'])
    expect(ingredientsIn('Ajouter les oignons et les pommes de terre.', list).map((g) => g.name)).toEqual(['Oignon', 'Pommes de terre'])
    expect(ingredientsIn('Battre les oeufs.', [{ name: 'Œufs' }, { name: 'Bœuf' }]).map((g) => g.name)).toEqual(['Œufs'])
  })
})
