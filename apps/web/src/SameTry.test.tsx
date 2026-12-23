import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { noteTried, planPhotos, planText, type Operation, type ReviewChange, type ReviewItem } from './lib/proposals'
import { sameTry } from './lib/sameTry'
import { clearMemory } from './lib/memory'
import { ServiceError } from './services/types'
import { renderApp } from './test/render'
import { createFakeServices, fakeItem, proposedChange, proposedItem } from './test/fakeServices'

// The server saves, but its answer gets lost (2026-12-23): trying again must change nothing more.

const photo = (p: Partial<ReviewItem>): ReviewItem => ({ ...proposedItem(p), key: 'k', include: true, answered: false, ...p })
const change = (p: Partial<ReviewChange>): ReviewChange => ({ ...proposedChange(p), key: 'k', include: true, ...p })
const bread = (p = {}) => fakeItem({ id: 'f1', name: 'Bread', canonicalName: 'bread', location: 'fridge', quantity: 1, unit: 'loaf', ...p })
const firstUpdate = (ops: Operation[]) => ops.find((o) => o.kind === 'update')!

describe('the numbers given to what is added', () => {
  const lost = () => Promise.reject(new ServiceError('network'))

  it('are the same for the same thing after a failure, and new after a success, for another thing, or on sign-out', async () => {
    const send = vi.fn((ids: string[]) => Promise.resolve(ids))
    const tried: string[][] = []
    const fail = (ids: string[]) => (tried.push(ids), lost())
    await expect(sameTry(['a'], 2, fail)).rejects.toThrow()
    await expect(sameTry(['b'], 1, fail)).rejects.toThrow()
    expect(tried[0]).toHaveLength(2)
    expect(await sameTry(['a'], 2, send)).toEqual(tried[0])
    expect(await sameTry(['a'], 2, send)).not.toEqual(tried[0])
    clearMemory()
    expect(await sameTry(['b'], 1, send)).not.toEqual(tried[1])
  })

  it('are forgotten after 10 minutes', async () => {
    vi.useFakeTimers()
    try {
      let first: string[] = []
      await expect(sameTry(['c'], 1, (ids) => ((first = ids), lost()))).rejects.toThrow()
      vi.advanceTimersByTime(11 * 60_000)
      expect(await sameTry(['c'], 1, (ids) => Promise.resolve(ids))).not.toEqual(first)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('an amount saved although the answer got lost', () => {
  it('bought food is not added twice, whether this phone has seen the new amount or not', () => {
    const before = bread({ quantity: 5 })
    const bought = photo({ name: 'Bread', matchId: 'f1', quantity: 2, unit: 'loaf', bought: true })
    const sent = firstUpdate(planPhotos([bought], [before]).ops)
    const [again] = noteTried([bought], sent)
    for (const quantity of [5, 7]) expect(planPhotos([again], [bread({ quantity })]).ops).toMatchObject([{ patch: { quantity: 7 } }])
    // The amount corrected before trying again, and a change made on another phone meanwhile.
    expect(planPhotos([{ ...again, quantity: 3 }], [bread({ quantity: 7 })]).ops).toMatchObject([{ patch: { quantity: 8 } }])
    expect(planPhotos([again], [bread({ quantity: 4 })]).ops).toMatchObject([{ patch: { quantity: 6 } }])
  })

  it('a typed addition is not added twice', () => {
    const add = change({ action: 'add', itemId: 'f1', quantity: 2, unit: 'loaf' })
    const [again] = noteTried([add], firstUpdate(planText([add], [bread()]).ops))
    expect(planText([again], [bread({ quantity: 3 })]).ops).toMatchObject([{ patch: { quantity: 3 } }])
  })

  it('one of several packages is opened once, also when a single one was left', () => {
    const jar = (quantity: number) => fakeItem({ id: 's', name: 'Salsa', canonicalName: 'salsa', category: 'condiments', location: 'pantry', quantity, unit: 'jars' })
    const open = change({ action: 'update', itemId: 's', name: 'salsa', openedDaysAgo: 0 })
    for (const n of [3, 2]) {
      const [again] = noteTried([open], firstUpdate(planText([open], [jar(n)]).ops))
      expect(planText([again], [jar(n - 1)]).ops).toMatchObject([{ kind: 'update', patch: { quantity: n - 1 } }, { kind: 'add', item: { quantity: 1 } }])
    }
  })

  it('food already moved to the freezer is not doubled, then removed', () => {
    const frozen = photo({ name: 'Bread', canonicalName: 'bread', location: 'freezer', freezing: true, matchId: 'f1', quantity: 2, unit: 'loaf' })
    expect(planPhotos([frozen], [bread({ location: 'freezer', quantity: 2 })]).ops).toEqual([
      { kind: 'update', source: 'k', id: 'f1', patch: { location: 'freezer', quantity: 2, unit: 'loaf' } },
    ])
  })
})

describe('added on a bad connection', () => {
  it('a grocery line sent again after a lost answer is there once', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    const add = fake.services.shopping.add
    fake.services.shopping.add = vi.fn(async (...args: Parameters<typeof add>) => {
      const added = await add(...args)
      if (vi.mocked(fake.services.shopping.add).mock.calls.length === 1) throw new ServiceError('network')
      return added
    })
    renderApp(fake.services, '/list')
    const input = await screen.findByLabelText('Add an item')
    const send = () => fireEvent.submit(input.closest('form')!)
    fireEvent.change(input, { target: { value: 'Milk' } })
    send()
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    fireEvent.change(input, { target: { value: 'Milk' } })
    send()
    await waitFor(() => expect(fake.services.shopping.add).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
    expect(fake.state.shoppingItems.map((i) => i.name)).toEqual(['Milk'])
  })
})
