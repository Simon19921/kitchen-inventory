import { describe, expect, it } from 'vitest'
import i18n from './i18n'
import { formatWhen } from './lib/when'

const t = i18n.getFixedT('en')
const now = new Date('2026-12-17T15:00:00')

describe('"last synchronized" times', () => {
  it('today, yesterday, then a date', () => {
    expect(formatWhen(new Date('2026-12-17T09:24:00'), 'en-CA', t, now)).toMatch(/^today at 9:24/i)
    expect(formatWhen(new Date('2026-12-16T18:02:00'), 'en-CA', t, now)).toMatch(/^yesterday at 6:02/i)
    expect(formatWhen(new Date('2026-12-10T08:00:00'), 'en-CA', t, now)).toMatch(/Dec 10, 2026/)
  })
})
