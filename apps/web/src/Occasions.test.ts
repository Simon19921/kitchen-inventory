import { describe, expect, it } from 'vitest'
import { easter, occasionsFor, seasonOf, thanksgiving } from './lib/occasions'

const on = (iso: string) => new Date(`${iso}T12:00:00`)
const keys = (iso: string) => occasionsFor(on(iso)).map((o) => o.key)
const now = (iso: string) => occasionsFor(on(iso)).filter((o) => o.now).map((o) => o.key)

describe('seasons and holidays (M10)', () => {
  it('knows the dates of Easter and Thanksgiving', () => {
    expect(easter(2026)).toEqual([4, 5])
    expect(easter(2027)).toEqual([3, 28])
    expect(easter(2025)).toEqual([4, 20])
    expect(thanksgiving(2026)).toBe(12)
    expect(thanksgiving(2027)).toBe(11)
    expect(thanksgiving(2025)).toBe(13)
  })

  it('names the season from the month', () => {
    expect(seasonOf(on('2026-12-18'))).toBe('winter')
    expect(seasonOf(on('2027-02-28'))).toBe('winter')
    expect(seasonOf(on('2027-03-01'))).toBe('spring')
    expect(seasonOf(on('2027-07-15'))).toBe('summer')
    expect(seasonOf(on('2027-10-01'))).toBe('fall')
  })

  it('puts the season first, then what is on now, then the next holidays in date order', () => {
    expect(keys('2026-12-18')).toEqual(['winter', 'christmas', 'newyear', 'valentine', 'sugar', 'easter', 'bbq', 'stjean', 'thanksgiving', 'halloween'])
    expect(now('2026-12-18')).toEqual(['winter', 'christmas'])
    expect(now('2026-12-31')).toEqual(['winter', 'newyear'])
    expect(keys('2027-01-02')[1]).toBe('valentine')
    expect(now('2027-02-10')).toEqual(['winter', 'valentine'])
    // Easter 2027 is March 28: in sugar shack season too.
    expect(now('2027-03-20')).toEqual(['spring', 'sugar', 'easter'])
    expect(now('2027-06-20')).toEqual(['summer', 'bbq', 'stjean'])
    expect(now('2027-07-01')).toEqual(['summer', 'bbq'])
    expect(keys('2027-09-20')).toEqual(['fall', 'thanksgiving', 'halloween', 'christmas', 'newyear', 'valentine', 'sugar', 'easter', 'bbq', 'stjean'])
    expect(now('2027-10-05')).toEqual(['fall', 'thanksgiving'])
    expect(now('2027-10-20')).toEqual(['fall', 'halloween'])
    // Every holiday is offered all year, once.
    for (const d of ['2027-01-15', '2027-05-01', '2027-08-31', '2027-11-24']) expect(new Set(keys(d)).size).toBe(10)
  })
})
