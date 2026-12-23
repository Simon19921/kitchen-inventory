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

  it('reads fractions and half hours', () => {
    const s = (step: string) => timersIn(step).map((x) => [x.seconds, x.label])
    const cases: [string, number, string][] = [
      ['Laisser reposer 1/2 heure.', 1800, '30 min'],
      ['Simmer for 1/2 hour.', 1800, '30 min'],
      ['Reposer ½ heure.', 1800, '30 min'],
      ['Reposer une demi-heure.', 1800, '30 min'],
      ['Rest half an hour.', 1800, '30 min'],
      ['Rest for a half hour.', 1800, '30 min'],
      ['Bake 1 1/2 hours.', 5400, '1 h 30'],
      ['Bake 1-1/2 hours.', 5400, '1 h 30'],
      ['Cuire 1 h 1/2.', 5400, '1 h 30'],
      ['Cuire 1 heure 1/2.', 5400, '1 h 30'],
      ['Cuire 1½ heure.', 5400, '1 h 30'],
      ['Cuire 1 heure et demie.', 5400, '1 h 30'],
      ['Simmer an hour and a half.', 5400, '1 h 30'],
      ['Cuire 2 1/2 minutes.', 150, '2 min 30 s'],
      ['Bake 1 to 1 1/2 hours.', 3600, '1 h'],
      ['Cuire 1 à 1 1/2 heure.', 3600, '1 h'],
      ['Simmer 1/2 to 1 hour.', 1800, '30 min'],
      ['Simmer 1 hour and 30 minutes.', 5400, '1 h 30'],
      ['Cuire 10 à 12 minutes à 350 °F.', 600, '10 min'],
    ]
    for (const [step, seconds, label] of cases) expect(s(step), step).toEqual([[seconds, label]])
    expect(s('Add 1/2 cup of milk and 1 1/2 cups of flour.')).toEqual([])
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
