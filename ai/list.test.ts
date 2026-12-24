import { describe, expect, it } from 'vitest'
import { scoreList } from './list.ts'

const line = (name: string, quantity: string | null = null, crossedOut = false) => ({ name, quantity, crossedOut, unsure: false })

describe('written list eval scoring', () => {
  it('passes the right lines, accents and case ignored', () => {
    expect(scoreList({ expect: [{ name: '^poulet hache$', quantity: '^1 ?lb$' }, { name: '^cafe$', crossedOut: true }] }, [line('Poulet haché', '1 lb'), line('Café', null, true)])).toEqual({ passed: 3, total: 3, problems: [] })
  })

  it('counts a missing line, a wrong or invented amount, a missed crossing out and an extra line', () => {
    const r = scoreList({ expect: [{ name: '^milk$', quantity: '^2 l$' }, { name: '^eggs$' }, { name: '^bread$', crossedOut: true }, { name: '^leeks$' }] }, [line('Milk', '4 L'), line('Eggs', '12'), line('Bread'), line('Groceries')])
    expect(r).toMatchObject({ passed: 0, total: 5 })
    expect(r.problems).toHaveLength(5)
  })

  it('other lines are fine when only some are named', () => {
    expect(scoreList({ expect: [{ name: '^milk$' }], some: true }, [line('Milk'), line('Bread')])).toEqual({ passed: 1, total: 1, problems: [] })
  })
})
