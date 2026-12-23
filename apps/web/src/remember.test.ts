import { expect, it, vi } from 'vitest'
import { remember } from './lib/remember'

it('works each text out once, "nothing" included, and starts over when full', () => {
  const of = vi.fn((s: string) => (s === 'none' ? null : s.toUpperCase()))
  const upper = remember(of, 2)
  expect([upper('a'), upper('a'), upper('none'), upper('none')]).toEqual(['A', 'A', null, null])
  expect(of).toHaveBeenCalledTimes(2)
  expect([upper('b'), upper('a')]).toEqual(['B', 'A'])
  expect(of).toHaveBeenCalledTimes(4)
})
