import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import i18n from './i18n'
import { planAlerts } from './lib/androidAlerts'
import { fakeItem } from './test/fakeServices'

// A time zone where clocks change, whatever the computer's is (this file only).
beforeAll(() => void vi.stubEnv('TZ', 'America/Toronto'))
afterAll(() => void vi.unstubAllEnvs())

it('Android alerts stay at the chosen time after the clocks change', () => {
  // Proof that the zone is the one asked for: winter, then summer time.
  expect([new Date(2027, 0, 1).getTimezoneOffset(), new Date(2027, 6, 1).getTimezoneOffset()]).toEqual([300, 240])
  // The clocks go forward on 2027-03-14.
  const plan = planAlerts(i18n.getFixedT('en'), [fakeItem({ name: 'Milk', expiresOn: '2027-03-15' })], '08:00', 2, new Date(2027, 2, 13, 7, 0))
  expect(plan.map((a) => new Date(a.at).toISOString())).toEqual(['2027-03-13T13:00:00.000Z', '2027-03-14T12:00:00.000Z', '2027-03-15T12:00:00.000Z'])
})
