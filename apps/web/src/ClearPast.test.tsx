import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { todayIso } from './lib/inventory'
import { ServiceError } from './services/types'
import { createFakeServices, fakeItem } from './test/fakeServices'
import { renderApp } from './test/render'

const isoIn = (days: number) => {
  const d = new Date()
  return todayIso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, 12))
}

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})
afterEach(() => act(() => i18n.changeLanguage('en')))

const past = (name: string, days = 2) => ({ id: name.toLowerCase(), name, expiresOn: isoIn(-days) })
const three = [past('Ham', 3), past('Milk', 2), past('Yogurt', 1), { id: 'eggs', name: 'Eggs', expiresOn: isoIn(2) }]

async function start(opts: Parameters<typeof createFakeServices>[0] = {}, path = '/inventory?soon=1') {
  const fake = createFakeServices({ signedIn: true, household: true, items: three, ...opts })
  renderApp(fake.services, path)
  await screen.findAllByRole('link', { name: new RegExp(String((opts.items ?? three)[0]!.name)) })
  return fake
}
const offer = () => screen.queryByRole('button', { name: /past (its|their) date/ })
const open = () => fireEvent.click(offer()!)
const card = () => screen.getByRole('group', { name: 'Tick what is gone' })
const boxes = () => within(card()).getAllByRole('checkbox') as HTMLInputElement[]
const box = (name: string) => within(card()).getByRole('checkbox', { name: new RegExp(name) }) as HTMLInputElement
const press = (name: string) => fireEvent.click(within(card()).getByRole('button', { name }))
const says = (text: string) => waitFor(() => expect(screen.getByText(text).closest('[role="status"]')).not.toBeNull())
const ids = (fake: ReturnType<typeof createFakeServices>) => fake.state.items.map((i) => i.id).sort()

describe('clearing what is past its date', () => {
  it('is not offered for one past food', async () => {
    await start({ items: [past('Ham'), { name: 'Eggs', expiresOn: isoIn(1) }] })
    expect(offer()).toBeNull()
  })

  it('is not offered without the Expires soon filter', async () => {
    // Enough foods for the filters to show.
    await start({ items: [...three, ...['Rice', 'Oats', 'Salt', 'Tea'].map((name) => ({ name }))] }, '/inventory')
    expect(offer()).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^Expires soon/ }))
    await waitFor(() => expect(offer()).not.toBeNull())
  })

  it('is not offered to someone who only does recipes and the list', async () => {
    await start({ myRole: 'recipes' })
    expect(offer()).toBeNull()
  })

  it('counts only the past foods shown', async () => {
    await start({ items: [past('Ham'), past('Milk'), { ...past('Peas'), location: 'freezer' }] }, '/inventory?soon=1&in=fridge')
    expect(offer()).toHaveTextContent('2 are past their date')
  })

  it('starts with nothing ticked, and Cancel or Escape give the focus back', async () => {
    const fake = await start()
    expect(offer()).toHaveTextContent('3 are past their date')
    open()
    expect(boxes()).toHaveLength(3)
    expect(boxes().some((b) => b.checked)).toBe(false)
    expect(boxes()[0]).toHaveFocus()
    expect(within(card()).getByRole('button', { name: 'Used it all' })).toBeDisabled()
    expect(within(card()).getByRole('button', { name: 'Threw it out' })).toBeDisabled()
    press('Tick all')
    expect(boxes().every((b) => b.checked)).toBe(true)
    press('Untick all')
    expect(boxes().some((b) => b.checked)).toBe(false)
    press('Cancel')
    expect(offer()).toHaveFocus()
    open()
    fireEvent.keyDown(boxes()[0]!, { key: 'Escape' })
    expect(screen.queryByRole('group', { name: 'Tick what is gone' })).toBeNull()
    expect(offer()).toHaveFocus()
    expect(ids(fake)).toEqual(['eggs', 'ham', 'milk', 'yogurt'])
  })

  it('counts thrown out and used up, and Undo brings back and uncounts', async () => {
    const fake = await start({ items: [...three, past('Rice'), past('Soup')] })
    open()
    fireEvent.click(box('Ham'))
    fireEvent.click(box('Milk'))
    press('Threw it out')
    await says('Thrown out: 2 foods')
    expect(fake.state.outcomes).toEqual({ used: 0, thrown: 2 })
    expect(ids(fake)).toEqual(['eggs', 'rice', 'soup', 'yogurt'])
    await waitFor(() => expect(screen.getByRole('button', { name: 'Undo' })).toHaveFocus())

    open()
    fireEvent.click(box('Rice'))
    press('Used it all')
    await says('Used: 1 food')
    expect(screen.getByText('Thrown out: 2 foods')).toBeInTheDocument()
    expect(fake.state.outcomes).toEqual({ used: 1, thrown: 2 })

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await says('3 foods are back')
    expect(fake.state.outcomes).toEqual({ used: 0, thrown: 0 })
    expect(ids(fake)).toEqual(['eggs', 'ham', 'milk', 'rice', 'soup', 'yogurt'])
  })

  it('keeps Undo when nothing is left and when the filter changes', async () => {
    await start({ items: [past('Ham'), past('Milk'), { name: 'Eggs', expiresOn: isoIn(2) }] })
    open()
    press('Tick all')
    press('Threw it out')
    await says('Thrown out: 2 foods')
    fireEvent.click(screen.getByRole('button', { name: /^Expires soon/ }))
    expect(screen.getByText('Thrown out: 2 foods')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByText('Thrown out: 2 foods')).toBeNull()
  })

  it('keeps a failed one ticked with the error, and Undo covers the others', async () => {
    const fake = await start()
    open()
    press('Tick all')
    fake.state.writesBeforeFailure = 1
    press('Threw it out')
    await says('Thrown out: 2 foods')
    expect(within(card()).getByRole('alert')).toHaveTextContent(i18n.t('errors.network'))
    expect(boxes()).toHaveLength(1)
    expect(boxes()[0]!.checked).toBe(true)
    expect(fake.state.outcomes.thrown).toBe(2)
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await says('2 foods are back')
    expect(fake.state.outcomes.thrown).toBe(0)
    expect(ids(fake)).toEqual(['eggs', 'ham', 'milk', 'yogurt'])
  })

  it('counts once a food whose answer got lost, then tried again', async () => {
    const fake = await start()
    open()
    fireEvent.click(box('Ham'))
    fake.state.lostAnswers = 1
    fake.state.noReads = true
    press('Threw it out')
    await within(card()).findByRole('alert')
    expect(box('Ham').checked).toBe(true)
    fake.state.noReads = false
    press('Threw it out')
    await says('Thrown out: 1 food')
    expect(fake.state.outcomes.thrown).toBe(1)
  })

  it('never removes a food that another phone removed or re-dated meanwhile', async () => {
    const fake = await start({ items: [...three, past('Rice')] })
    open()
    press('Tick all')
    act(() => fake.remoteChange({ type: 'remove', id: 'ham' }))
    act(() => fake.remoteChange({ type: 'upsert', item: fakeItem({ id: 'milk', name: 'Milk', expiresOn: isoIn(1) }) }))
    expect(boxes()).toHaveLength(2)
    press('Threw it out')
    await says('Thrown out: 2 foods')
    expect(fake.state.outcomes.thrown).toBe(2)
    expect(ids(fake)).toEqual(['eggs', 'milk'])
  })

  /** A change on another phone that this one hasn't received yet. */
  const unseen = (fake: Awaited<ReturnType<typeof start>>, id: string, patch: object) => {
    fake.state.items = fake.state.items.map((i) => (i.id === id ? { ...i, ...patch } : i))
  }

  it('leaves alone a food bought again on another phone, even before this one knows', async () => {
    const fake = await start()
    open()
    press('Tick all')
    unseen(fake, 'milk', { expiresOn: isoIn(9), quantity: 4 })
    press('Threw it out')
    await says('Thrown out: 2 foods')
    expect(screen.getByText('1 food was changed on another phone: left as it is')).toBeInTheDocument()
    expect(fake.state.items.find((i) => i.id === 'milk')).toMatchObject({ expiresOn: isoIn(9), quantity: 4 })
    expect(fake.state.outcomes).toEqual({ used: 0, thrown: 2 })
  })

  it('the same when only its amount changed', async () => {
    const fake = await start()
    open()
    fireEvent.click(box('Milk'))
    unseen(fake, 'milk', { quantity: 6 })
    press('Used it all')
    await says('1 food was changed on another phone: left as it is')
    expect(ids(fake)).toContain('milk')
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
  })

  it('what another phone removed first is not counted here, nor brought back by Undo', async () => {
    const fake = await start()
    open()
    press('Tick all')
    await fake.services.inventory.remove('ham', 'used')
    press('Threw it out')
    await says('Thrown out: 2 foods')
    expect(screen.queryByText(/changed on another phone/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await says('2 foods are back')
    expect(ids(fake)).toEqual(['eggs', 'milk', 'yogurt'])
    expect(fake.state.outcomes).toEqual({ used: 1, thrown: 0 })
  })

  it('lost answers: what went through is counted, and Undo covers it', async () => {
    const fake = await start()
    open()
    press('Tick all')
    fake.state.lostAnswers = 3
    press('Threw it out')
    await says('Thrown out: 3 foods')
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await says('3 foods are back')
    expect(fake.state.outcomes.thrown).toBe(0)
  })

  it('no answer and no list to look at: Undo comes once the live feed shows them gone', async () => {
    const fake = await start()
    open()
    fireEvent.click(box('Ham'))
    fake.state.lostAnswers = 1
    fake.state.noReads = true
    press('Threw it out')
    await within(card()).findByRole('alert')
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
    act(() => fake.remoteChange({ type: 'remove', id: 'ham' }))
    await says('Thrown out: 1 food')
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await says('1 food is back')
    expect(ids(fake)).toEqual(['eggs', 'ham', 'milk', 'yogurt'])
  })

  it('an Undo whose answer got lost is done, and nothing is counted twice after it', async () => {
    const fake = await start()
    open()
    press('Tick all')
    press('Threw it out')
    await says('Thrown out: 3 foods')
    fake.state.lostAnswers = 1
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await says('3 foods are back')
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
    open()
    press('Tick all')
    press('Used it all')
    await says('Used: 3 foods')
    expect(screen.queryByText(/^Thrown out/)).toBeNull()
  })

  it('another word on the second try is the one that counts, when the first never went through', async () => {
    const fake = await start()
    open()
    fireEvent.click(box('Ham'))
    fake.services.inventory.list = async () => Promise.reject(new ServiceError('network'))
    fake.state.writesBeforeFailure = 0
    press('Threw it out')
    await within(card()).findByRole('alert')
    press('Used it all')
    await says('Used: 1 food')
    expect(screen.queryByText(/^Thrown out/)).toBeNull()
    expect(fake.state.outcomes).toEqual({ used: 1, thrown: 0 })
  })

  it('a removal that was never sent is not claimed when the other phone removes the food later', async () => {
    const fake = await start()
    open()
    fireEvent.click(box('Ham'))
    fake.services.inventory.list = async () => Promise.reject(new ServiceError('network'))
    fake.state.writesBeforeFailure = 0
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      press('Threw it out')
      await act(() => vi.advanceTimersByTimeAsync(1000))
      expect(within(card()).getByRole('alert')).toBeInTheDocument()
      press('Cancel')
      await act(() => vi.advanceTimersByTimeAsync(2 * 60_000))
      act(() => fake.remoteChange({ type: 'remove', id: 'ham' }))
      expect(screen.queryByText(/^Thrown out/)).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('without the list to look at, it doesn’t say another phone changed the food', async () => {
    const fake = await start()
    open()
    fireEvent.click(box('Ham'))
    await fake.services.inventory.remove('ham', 'used')
    fake.services.inventory.list = async () => Promise.reject(new ServiceError('network'))
    press('Threw it out')
    expect(await within(card()).findByRole('alert')).toHaveTextContent(i18n.t('errors.network'))
    expect(screen.queryByText(/changed on another phone/)).toBeNull()
  })

  it('says so when Undo may not bring anything back any more', async () => {
    const fake = await start()
    open()
    press('Tick all')
    press('Threw it out')
    await says('Thrown out: 3 foods')
    fake.services.inventory.restore = async () => []
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await screen.findByText(i18n.t('errors.not_allowed'))).toBeInTheDocument()
    expect(screen.queryByText(/are back/)).toBeNull()
  })

  it('does nothing twice on a double tap', async () => {
    const fake = await start()
    let calls = 0
    const real = fake.services.inventory.removeSeen
    fake.services.inventory.removeSeen = (seen, as) => (calls++, real(seen, as))
    open()
    press('Tick all')
    const button = within(card()).getByRole('button', { name: 'Threw it out' })
    // Both taps before the screen is redrawn.
    act(() => {
      button.click()
      button.click()
    })
    await says('Thrown out: 3 foods')
    expect(calls).toBe(3)
  })

  it('sends at most 5 removals at a time', async () => {
    const fake = await start({ items: Array.from({ length: 12 }, (_, i) => past(`Food ${i}`)) })
    let now = 0
    let most = 0
    const real = fake.services.inventory.removeSeen
    fake.services.inventory.removeSeen = async (seen, as) => {
      most = Math.max(most, ++now)
      await new Promise((done) => setTimeout(done, 5))
      now--
      return real(seen, as)
    }
    open()
    press('Tick all')
    press('Used it all')
    await says('Used: 12 foods')
    expect(most).toBe(5)
  })

  it('agrees in French', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    const fake = createFakeServices({ signedIn: true, household: true, items: three })
    fake.state.profile.preferredLanguage = 'fr-CA'
    renderApp(fake.services, '/inventory?soon=1')
    fireEvent.click(await screen.findByRole('button', { name: /3 aliments ont dépassé leur date/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Tout cocher' }))
    fireEvent.click(screen.getByRole('button', { name: 'Jeté' }))
    await says('3 aliments jetés')
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    await says('3 aliments sont de retour')
  })
})
