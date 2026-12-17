import { describe, expect, it } from 'vitest'
import * as app from '../../../../apps/web/src/services/types.ts'
import { CATEGORIES, LOCATIONS, MAX_PHOTOS_PER_REQUEST } from './schemas.ts'

// The app and the functions each keep a copy of these lists (no shared package): they must match.
describe('constants shared with the app', () => {
  it('match', () => {
    expect([...app.LOCATIONS]).toEqual([...LOCATIONS])
    expect([...app.CATEGORIES]).toEqual([...CATEGORIES])
    expect(app.MAX_PHOTOS_PER_REQUEST).toBe(MAX_PHOTOS_PER_REQUEST)
  })
})
