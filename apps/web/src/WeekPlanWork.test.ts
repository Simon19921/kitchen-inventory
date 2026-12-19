import { describe, expect, it } from 'vitest'
import { isWorkday, planWork } from './lib/week'

// 2026-12-21 is a Monday.
const week = ['2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25']

describe('week plan generator: what to ask for', () => {
  it('knows workdays', () => {
    expect(week.map(isWorkday)).toEqual([false, false, true, true, true, true, true])
  })

  it('suppers for 7 days: one request of 7', () => {
    expect(planWork({ days: week, meals: ['supper'], leftovers: false }, [])).toEqual({ requests: [{ meal: 'supper', days: week }], leftovers: [] })
  })

  it('skips what is planned already', () => {
    const w = planWork({ days: week, meals: ['supper', 'breakfast'], leftovers: false }, [{ day: '2026-12-21', meal: 'supper' }])
    expect(w.requests.map((r) => [r.meal, r.days.length])).toEqual([['breakfast', 7], ['supper', 6]])
  })

  it('leftovers: a supper feeds the next workday’s lunch, which then needs no recipe', () => {
    const w = planWork({ days: week, meals: ['lunch', 'supper'], leftovers: true }, [{ day: '2026-12-23', meal: 'lunch' }])
    // Suppers of Sat 19 → Sun 20 (not a workday); Sun 20 → Mon 21; … Wed 23 → Thu 24; Thu 24 → Fri 25; Fri 25 → Sat 26 (no).
    // Tue 22 → Wed 23 is already planned.
    expect(w.leftovers).toEqual([
      { supper: '2026-12-20', lunch: '2026-12-21' },
      { supper: '2026-12-21', lunch: '2026-12-22' },
      { supper: '2026-12-23', lunch: '2026-12-24' },
      { supper: '2026-12-24', lunch: '2026-12-25' },
    ])
    // Lunches left for the AI: the weekend ones (Wed 23 is planned).
    expect(w.requests).toEqual([{ meal: 'lunch', days: ['2026-12-19', '2026-12-20'] }, { meal: 'supper', days: week }])
  })

  it('leftovers without lunch chosen still fill the workday lunches; nothing chosen asks nothing', () => {
    const w = planWork({ days: week.slice(2, 4), meals: ['supper'], leftovers: true }, [])
    expect(w.leftovers).toEqual([{ supper: '2026-12-21', lunch: '2026-12-22' }, { supper: '2026-12-22', lunch: '2026-12-23' }])
    expect(planWork({ days: [], meals: ['supper'], leftovers: true }, [])).toEqual({ requests: [], leftovers: [] })
  })
})
