import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from './i18n'
import { noteTried, planPhotos, planText, type Operation, type ReviewChange, type ReviewItem } from './lib/proposals'
import { sameTry } from './lib/sameTry'
import { hasPatch } from './lib/noAnswer'
import { clearMemory } from './lib/memory'
import { todayIso } from './lib/inventory'
import { ServiceError } from './services/types'
import { renderApp } from './test/render'
import { createFakeServices, fakeItem, proposedChange, proposedItem } from './test/fakeServices'

// The server saves, but its answer gets lost (2026-12-23): trying again must change nothing more.

const photo = (p: Partial<ReviewItem>): ReviewItem => ({ ...proposedItem(p), key: 'k', include: true, answered: false, ...p })
const change = (p: Partial<ReviewChange>): ReviewChange => ({ ...proposedChange(p), key: 'k', include: true, ...p })
const bread = (p = {}) => fakeItem({ id: 'f1', name: 'Bread', canonicalName: 'bread', location: 'fridge', quantity: 1, unit: 'loaf', ...p })
/** The failed first update of a plan, as the screens note it. */
const failed = (ops: Operation[], reason = new ServiceError('network', '', true)) => ({ failed: ops.find((o) => o.kind === 'update')!, reason })

describe('the numbers given to what is added', () => {
  const lost = () => Promise.reject(new ServiceError('network'))

  it('are the same for the same thing after a failure, and new after a success, for another thing, or on sign-out', async () => {
    const send = vi.fn((ids: string[]) => Promise.resolve(ids))
    const tried: string[][] = []
    const fail = (ids: string[]) => (tried.push(ids), lost())
    await expect(sameTry(['a'], 2, fail)).rejects.toThrow()
    await expect(sameTry(['b'], 1, fail)).rejects.toThrow()
    expect(tried[0]).toHaveLength(2)
    // Another thing, as many of it: its own numbers, or the server would say it has it already.
    expect(await sameTry(['other'], 1, send)).not.toEqual(tried[1])
    expect(await sameTry(['a'], 2, send)).toEqual(tried[0])
    expect(await sameTry(['a'], 2, send)).not.toEqual(tried[0])
    clearMemory()
    expect(await sameTry(['b'], 1, send)).not.toEqual(tried[1])
  })

  it('go by what is added, not only its kind: eggs after a failed milk are a new entry', async () => {
    let milk: string[] = []
    await expect(sameTry(['food', 'Milk'], 1, (ids) => ((milk = ids), lost()))).rejects.toThrow()
    expect(await sameTry(['food', 'Eggs'], 1, (ids) => Promise.resolve(ids))).not.toEqual(milk)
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

describe('an amount that may be saved although no answer came', () => {
  it('bought food is not added twice, whether this phone has seen the new amount or not', () => {
    const before = bread({ quantity: 5 })
    const bought = photo({ name: 'Bread', matchId: 'f1', quantity: 2, unit: 'loaf', bought: true })
    const [again] = noteTried([bought], failed(planPhotos([bought], [before]).ops))
    for (const quantity of [5, 7]) expect(planPhotos([again], [bread({ quantity })]).ops).toMatchObject([{ patch: { quantity: 7 } }])
    // The amount corrected before trying again, and a change made on another phone meanwhile.
    expect(planPhotos([{ ...again, quantity: 3 }], [bread({ quantity: 7 })]).ops).toMatchObject([{ patch: { quantity: 8 } }])
    expect(planPhotos([again], [bread({ quantity: 4 })]).ops).toMatchObject([{ patch: { quantity: 6 } }])
  })

  it('nor when the database rounded it: 1 kg and 455 g is kept as 1.46', () => {
    const add = change({ action: 'add', itemId: 'f1', quantity: 455, unit: 'g' })
    const [again] = noteTried([add], failed(planText([add], [bread({ unit: 'kg' })]).ops))
    expect(planText([again], [bread({ quantity: 1.46, unit: 'kg' })]).ops).toMatchObject([{ patch: { quantity: 1.455 } }])
  })

  it('a refusal is not taken for a save: the other phone’s 12 and these 12 both count', () => {
    const eggs = change({ action: 'add', itemId: 'f1', quantity: 12, unit: 'loaf' })
    const ops = planText([eggs], [bread({ quantity: 2 })]).ops
    const [again] = noteTried([eggs], failed(ops, new ServiceError('network')))
    expect(planText([again], [bread({ quantity: 14 })]).ops).toMatchObject([{ patch: { quantity: 26 } }])
  })

  it('two additions to one item in a sentence, the first of them saved: each counts once', () => {
    const a = change({ key: 'a', action: 'add', itemId: 'f1', quantity: 2, unit: 'loaf' })
    const b = { ...a, key: 'b' }
    const again = noteTried([a, b], failed(planText([a, b], [bread()]).ops))
    expect(planText(again, [bread({ quantity: 3 })]).ops).toMatchObject([{ patch: { quantity: 3 } }, { patch: { quantity: 5 } }])
    // The saved one unticked since: it stays, and the other one comes on top.
    expect(planText([{ ...again[0], include: false }, again[1]], [bread({ quantity: 3 })]).ops).toMatchObject([{ patch: { quantity: 5 } }])
  })

  it('one of several packages is opened once, also when a single one was left', () => {
    const jar = (quantity: number) => fakeItem({ id: 's', name: 'Salsa', canonicalName: 'salsa', category: 'condiments', location: 'pantry', quantity, unit: 'jars' })
    const open = change({ action: 'update', itemId: 's', name: 'salsa', openedDaysAgo: 0 })
    for (const n of [3, 2]) {
      const [again] = noteTried([open], failed(planText([open], [jar(n)]).ops))
      expect(planText([again], [jar(n - 1)]).ops).toMatchObject([{ kind: 'update', patch: { quantity: n - 1 } }, { kind: 'add', item: { quantity: 1 } }])
    }
  })

  it('food already moved to the freezer is not doubled, then removed', () => {
    const frozen = photo({ name: 'Bread', canonicalName: 'bread', location: 'freezer', freezing: true, matchId: 'f1', quantity: 2, unit: 'loaf' })
    expect(planPhotos([frozen], [bread({ location: 'freezer', quantity: 2 })]).ops).toEqual([
      { kind: 'update', source: 'k', id: 'f1', patch: { location: 'freezer', quantity: 2, unit: 'loaf' } },
    ])
  })

  it('knows its own change again: rounded, trimmed, emptied', () => {
    const now = bread({ quantity: 1.46, unit: null, expiresOn: '2026-12-30' })
    expect(hasPatch(now, { quantity: 1.455, unit: ' ', name: ' Bread ', expiresOn: '2026-12-30' })).toBe(true)
    expect(hasPatch(now, { quantity: 1.4 })).toBe(false)
    expect(hasPatch(bread({ unit: 'l', canonicalName: 'bread' }), { unit: 'L' })).toBe(false)
    expect(hasPatch(bread({ canonicalName: 'bread' }), { canonicalName: 'Bread' })).toBe(true)
    expect(hasPatch(now, { quantity: null })).toBe(false)
    expect(hasPatch(now, { quantity: 1.46, expiresOn: null })).toBe(false)
  })
})

describe('on a bad connection', () => {
  // Each test starts without the list the one before kept on the phone.
  beforeEach(() => localStorage.clear())
  const start = (items: NonNullable<Parameters<typeof fakeItem>[0]>[] = []) => createFakeServices({ signedIn: true, household: true, items })
  const amounts = (fake: ReturnType<typeof start>) => fake.state.items.map((i) => i.quantity).sort()
  const chili = { id: 'c', name: 'Chili', category: 'other' as const, location: 'fridge' as const, quantity: 4, unit: 'cups' }
  const halve = async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Used or thrown out: Chili' }))
    fireEvent.click(await screen.findByRole('button', { name: '½ left' }))
  }

  it('a change whose answer got lost is found to be saved: no error, done once', async () => {
    const fake = start([chili])
    renderApp(fake.services, '/inventory')
    await screen.findByRole('button', { name: 'Used or thrown out: Chili' })
    fake.state.lostAnswers = 1
    await halve()
    expect(await screen.findByRole('button', { name: 'Undo' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(amounts(fake)).toEqual([2])
  })

  it('a change that was not saved says so, and the next try does it once', async () => {
    const fake = start([chili])
    renderApp(fake.services, '/inventory')
    await screen.findByRole('button', { name: 'Used or thrown out: Chili' })
    fake.state.writesBeforeFailure = 0
    await halve()
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(amounts(fake)).toEqual([4])
    fireEvent.click(screen.getByRole('button', { name: '½ left' }))
    await waitFor(() => expect(amounts(fake)).toEqual([2]))
  })

  it('two breads frozen onto one, with two failures in a row: nothing is lost', async () => {
    const loaf = (id: string, name: string, location: 'fridge' | 'freezer', quantity: number) => ({ id, name, canonicalName: 'bread', category: 'bakery' as const, location, quantity, unit: 'loaf' })
    const fake = start([loaf('a', 'Bread', 'fridge', 2), loaf('b', 'White bread', 'fridge', 1), loaf('z', 'Bread', 'freezer', 3)])
    const seen = (key: string, matchId: string, quantity: number) => photo({ key, name: 'Bread', canonicalName: 'bread', location: 'freezer', freezing: true, matchId, quantity, unit: 'loaf' })
    let entries = [seen('ka', 'a', 2), seen('kb', 'b', 1)]
    // First try: 5 is saved in the freezer without an answer. Second: that is seen, then the removal fails.
    entries = noteTried(entries, failed(planPhotos(entries, fake.state.items).ops))
    fake.state.items = fake.state.items.map((i) => (i.id === 'z' ? { ...i, quantity: 5 } : i))
    expect(planPhotos(entries, fake.state.items).ops[0]).toMatchObject({ id: 'z', patch: { quantity: 5 } })
    entries = [{ ...entries[0], joined: true, tried: undefined }, entries[1]]
    expect(planPhotos(entries, fake.state.items).ops).toMatchObject([
      { kind: 'remove', id: 'a' },
      { kind: 'update', id: 'z', patch: { quantity: 6 } },
      { kind: 'remove', id: 'b' },
    ])
  })

  it('“½ left” tapped again once the saved half shows up: half, not a quarter, and Undo gives all of it back', async () => {
    const fake = start([chili])
    renderApp(fake.services, '/inventory')
    await screen.findByRole('button', { name: 'Used or thrown out: Chili' })
    fake.state.lostAnswers = 1
    fake.state.noReads = true
    await halve()
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    act(() => fake.remoteChange({ type: 'upsert', item: fake.state.items[0] }))
    fireEvent.click(screen.getByRole('button', { name: '½ left' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(amounts(fake)).toEqual([4]))
  })

  it('Undo of a half whose answer got lost can be tapped again: all of it back, not “changed since”', async () => {
    const fake = start([chili])
    renderApp(fake.services, '/inventory')
    await screen.findByRole('button', { name: 'Used or thrown out: Chili' })
    await halve()
    const undo = await screen.findByRole('button', { name: 'Undo' })
    fake.state.lostAnswers = 1
    fake.state.noReads = true
    fireEvent.click(undo)
    await waitFor(() => expect(amounts(fake)).toEqual([4]))
    await waitFor(() => expect(undo).not.toHaveAttribute('aria-busy', 'true'))
    act(() => fake.remoteChange({ type: 'upsert', item: fake.state.items[0] }))
    fireEvent.click(undo)
    expect(await screen.findByText('Chili: undone.')).toBeInTheDocument()
    expect(amounts(fake)).toEqual([4])
  })

  it('“½ left” tapped again keeps a date typed since the first tap', async () => {
    const fake = start([{ id: 'c', name: 'Chili', canonicalName: 'salsa', category: 'condiments', location: 'fridge', quantity: 1, unit: 'jar', expiresOn: '2099-01-01', expiryEstimated: true }])
    renderApp(fake.services, '/inventory')
    await screen.findByRole('button', { name: 'Used or thrown out: Chili' })
    fake.state.lostAnswers = 1
    fake.state.noReads = true
    await halve()
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    const typed = todayIso()
    act(() => fake.remoteChange({ type: 'upsert', item: { ...fake.state.items[0], expiresOn: typed, expiryEstimated: false } }))
    fireEvent.click(screen.getByRole('button', { name: '½ left' }))
    expect(await screen.findByRole('button', { name: 'Undo' })).toBeInTheDocument()
    expect(fake.state.items[0]).toMatchObject({ quantity: 0.5, expiresOn: typed, expiryEstimated: false, openedOn: todayIso() })
  })

  it('“Ate a portion” tapped again with one of two left: it stays, and is not counted as finished', async () => {
    const fake = start([{ ...chili, category: 'leftovers', quantity: 2, unit: 'portions' }])
    renderApp(fake.services, '/')
    fireEvent.click(await screen.findByRole('button', { name: /^Leftovers to eat/ }))
    const eat = await screen.findByRole('button', { name: 'Ate a portion: Chili' })
    fake.state.lostAnswers = 1
    fake.state.noReads = true
    fireEvent.click(eat)
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    act(() => fake.remoteChange({ type: 'upsert', item: fake.state.items[0] }))
    fireEvent.click(screen.getByRole('button', { name: 'Ate a portion: Chili' }))
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
    expect(amounts(fake)).toEqual([1])
    expect(fake.state.outcomes).toEqual({ used: 0, thrown: 0 })
  })

  it('once a later tap is answered, the next “½ left” halves what is there again', async () => {
    const fake = start([chili])
    renderApp(fake.services, '/inventory')
    await screen.findByRole('button', { name: 'Used or thrown out: Chili' })
    fake.state.lostAnswers = 1
    fake.state.noReads = true
    await halve()
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    act(() => fake.remoteChange({ type: 'upsert', item: fake.state.items[0] }))
    // Tapped again: counted once (2). This one is answered.
    fireEvent.click(screen.getByRole('button', { name: '½ left' }))
    await screen.findByRole('button', { name: 'Undo' })
    await halve()
    await waitFor(() => expect(amounts(fake)).toEqual([1]))
  })

  it('an unanswered “½ left” that was not saved leaves alone an amount changed on another phone', async () => {
    const fake = start([chili])
    renderApp(fake.services, '/inventory')
    await screen.findByRole('button', { name: 'Used or thrown out: Chili' })
    fake.state.writesBeforeFailure = 0
    // Neither the save nor the look afterwards gets through.
    const list = fake.services.inventory.list
    fake.services.inventory.list = () => Promise.reject(new ServiceError('network'))
    await halve()
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    fake.services.inventory.list = list
    act(() => fake.remoteChange({ type: 'upsert', item: { ...fake.state.items[0], quantity: 3 } }))
    fireEvent.click(screen.getByRole('button', { name: '½ left' }))
    await waitFor(() => expect(amounts(fake)).toEqual([1.5]))
  })

  it('10 minutes after an unanswered “½ left”, a tap is a new one', async () => {
    const fake = start([chili])
    renderApp(fake.services, '/inventory')
    await screen.findByRole('button', { name: 'Used or thrown out: Chili' })
    fake.state.lostAnswers = 1
    fake.state.noReads = true
    await halve()
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    act(() => fake.remoteChange({ type: 'upsert', item: fake.state.items[0] }))
    const later = Date.now() + 11 * 60_000
    const clock = vi.spyOn(Date, 'now').mockReturnValue(later)
    try {
      fireEvent.click(screen.getByRole('button', { name: '½ left' }))
      await waitFor(() => expect(amounts(fake)).toEqual([1]))
    } finally {
      clock.mockRestore()
    }
  })

  it.each([false, true])('more peas for the freezer (the list can’t be read after: %s): 1.5 kg, never 2', async (noReads) => {
    const fake = start([{ id: 'p', name: 'Peas', canonicalName: 'peas', category: 'frozen', location: 'freezer', quantity: 1, unit: 'kg' }])
    renderApp(fake.services, '/inventory/new?location=freezer')
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Peas' } })
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Where' })).getByRole('radio', { name: 'Freezer' }))
    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '500' } })
    fireEvent.change(screen.getByLabelText('Unit'), { target: { value: 'g' } })
    fake.state.lostAnswers = 1
    fake.state.noReads = noReads
    fireEvent.click(screen.getByRole('button', { name: 'Add to inventory' }))
    if (noReads) {
      expect(await screen.findByRole('alert')).toBeInTheDocument()
      // The live feed brings the saved amount, then the person tries again.
      act(() => fake.remoteChange({ type: 'upsert', item: fake.state.items[0] }))
      fireEvent.click(screen.getByRole('button', { name: 'Add to inventory' }))
    }
    expect(await screen.findByRole('heading', { name: 'Inventory' })).toBeInTheDocument()
    expect(amounts(fake)).toEqual([1.5])
  })

  it('more peas for the freezer, saved before the inventory has loaded: added to the peas there', async () => {
    const fake = start([{ id: 'p', name: 'Peas', canonicalName: 'peas', category: 'frozen', location: 'freezer', quantity: 1, unit: 'kg' }])
    const list = fake.services.inventory.list
    let arrive = () => {}
    const slow = new Promise<void>((r) => (arrive = r))
    fake.services.inventory.list = (id) => slow.then(() => list(id))
    renderApp(fake.services, '/inventory/new?in=freezer')
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Peas' } })
    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '500' } })
    fireEvent.change(screen.getByLabelText('Unit'), { target: { value: 'g' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add to inventory' }))
    expect(fake.state.items).toHaveLength(1)
    await act(async () => arrive())
    expect(await screen.findByRole('heading', { name: 'Inventory' })).toBeInTheDocument()
    expect(amounts(fake)).toEqual([1.5])
  })

  it.each([true, false])('“I opened a salsa” in two tries: one opened jar, with the jars’ own date (saved the first time: %s)', async (saved) => {
    const fake = start([{ id: 's', name: 'Salsa', canonicalName: 'salsa', category: 'condiments', location: 'pantry', quantity: 3, unit: 'jars', expiresOn: todayIso(), expiryEstimated: false }])
    fake.state.aiChanges = [proposedChange({ action: 'update', itemId: 's', name: 'salsa', openedDaysAgo: 0 })]
    const add = fake.services.inventory.add
    fake.services.inventory.add = vi.fn(async (...args: Parameters<typeof add>) => {
      const first = vi.mocked(fake.services.inventory.add).mock.calls.length === 1
      fake.state.noReads = first
      if (!first || saved) await add(...args)
      if (first) throw new ServiceError('network')
      return fake.state.items.at(-1)!
    })
    renderApp(fake.services, '/inventory/update')
    fireEvent.change(await screen.findByLabelText('What did you eat, throw out or buy?'), { target: { value: 'I opened a salsa' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm 1 change' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm 1 change' }))
    expect(await screen.findByRole('heading', { name: 'Inventory' })).toBeInTheDocument()
    expect(amounts(fake)).toEqual([1, 2])
    expect(fake.state.items.map((i) => i.expiresOn)).toEqual([todayIso(), todayIso()])
  })

  it.each([false, true])('a grocery line (the list can’t be read after: %s): there once', async (noReads) => {
    const fake = start()
    renderApp(fake.services, '/list')
    // Else a list that didn't load has a message of its own.
    await screen.findByText(i18n.t('empty.list'))
    const input = await screen.findByLabelText('Add an item')
    const send = () => {
      fireEvent.change(input, { target: { value: 'Milk' } })
      fireEvent.submit(input.closest('form')!)
    }
    fake.state.lostAnswers = 1
    fake.state.noReads = noReads
    send()
    if (noReads) {
      expect(await screen.findByRole('alert')).toBeInTheDocument()
      fake.state.noReads = false
      send()
    }
    await waitFor(() => {
      expect(screen.getByText('Milk')).toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })
    expect(fake.state.shoppingItems.map((i) => i.name)).toEqual(['Milk'])
  })
})
