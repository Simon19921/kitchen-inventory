import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { createFakeServices, fakeItem } from './test/fakeServices'
import { renderApp } from './test/render'
import { todayIso } from './lib/inventory'
import { freezesWell } from './lib/shelfLife'
import { addDays, beforeLeaving, checkTimeAway, leavingSoon, readTimesAway, saveTimesAway } from './lib/timeAway'

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})

const TODAY = '2027-01-05'
const fromToday = (n: number) => addDays(todayIso(), n)

describe('time away: what to freeze and what to eat', () => {
  it('freezes only what keeps well frozen', () => {
    expect(freezesWell({ name: 'Ground beef', category: 'meat' })).toBe(true)
    expect(freezesWell({ name: 'Leftovers: chili', category: 'leftovers' })).toBe(true)
    // Not known by name: meat keeps well frozen, the rest is to eat.
    expect(freezesWell({ name: 'Qwzx', category: 'meat' })).toBe(true)
    expect(freezesWell({ name: 'Qwzx', category: 'other' })).toBe(false)
    // FoodKeeper gives no time in the freezer: not to freeze.
    expect(freezesWell({ name: 'Sour cream', category: 'dairy' })).toBe(false)
    expect(freezesWell({ name: 'Eggs', category: 'eggs' })).toBe(false)
    expect(freezesWell({ name: 'Crème sure', category: 'dairy' })).toBe(false)
  })

  it('lists the food that goes bad before the day back, the first to go bad first', () => {
    const time = { leavesOn: '2027-01-08', backOn: '2027-01-11' }
    const items = [
      fakeItem({ id: 'cream', name: 'Sour cream', category: 'dairy', expiresOn: '2027-01-09' }),
      fakeItem({ id: 'beef', name: 'Ground beef', category: 'meat', expiresOn: '2027-01-06' }),
      // Still good the day back: it can be eaten then.
      fakeItem({ id: 'back', name: 'Chicken', category: 'meat', expiresOn: '2027-01-11' }),
      // Already past its date, already frozen, maybe spoiled, eaten, or no date: not for this.
      fakeItem({ id: 'past', name: 'Ham', category: 'meat', expiresOn: '2027-01-04' }),
      fakeItem({ id: 'frozen', name: 'Pork chops', category: 'meat', location: 'freezer', expiresOn: '2027-01-07' }),
      fakeItem({ id: 'spoiled', name: 'Salmon', category: 'seafood', status: 'maybe_spoiled', expiresOn: '2027-01-07' }),
      fakeItem({ id: 'used', name: 'Bacon', category: 'meat', status: 'used_up', expiresOn: '2027-01-07' }),
      fakeItem({ id: 'none', name: 'Rice', category: 'grains', expiresOn: null }),
      // Today counts: it can still be frozen today.
      fakeItem({ id: 'today', name: 'Bread', category: 'bakery', location: 'pantry', expiresOn: TODAY }),
    ]
    const { freeze, eat } = beforeLeaving(items, time, TODAY)
    expect(freeze.map((i) => i.id)).toEqual(['today', 'beef'])
    expect(eat.map((i) => i.id)).toEqual(['cream'])
  })
})

describe('time away: planning', () => {
  it('says why one can’t be added', () => {
    const planned = [{ leavesOn: '2027-01-08', backOn: '2027-01-10' }]
    expect(checkTimeAway({ leavesOn: '2027-01-04', backOn: '2027-01-06' }, planned, TODAY)).toBe('past')
    expect(checkTimeAway({ leavesOn: '2027-01-08', backOn: '2027-01-08' }, planned, TODAY)).toBe('days')
    expect(checkTimeAway({ leavesOn: '2027-01-08', backOn: '2027-03-10' }, planned, TODAY)).toBe('days')
    expect(checkTimeAway({ leavesOn: '2027-01-08', backOn: '2027-01-10' }, planned, TODAY)).toBe('same')
    expect(checkTimeAway({ leavesOn: TODAY, backOn: '2027-01-07' }, planned, TODAY)).toBeNull()
    const full = Array.from({ length: 10 }, (_, i) => ({ leavesOn: `2027-02-${String(i + 10)}`, backOn: `2027-02-${String(i + 11)}` }))
    expect(checkTimeAway({ leavesOn: TODAY, backOn: '2027-01-07' }, full, TODAY)).toBe('tooMany')
  })

  it('keeps them per household, the next first, and forgets the ones already over or broken', () => {
    saveTimesAway('h1', [
      { leavesOn: '2027-02-01', backOn: '2027-02-03' },
      { leavesOn: '2027-01-01', backOn: '2027-01-04' },
      { leavesOn: '2027-01-04', backOn: '2027-01-06' },
    ])
    localStorage.setItem('cache:away:h2', JSON.stringify([{ leavesOn: 'soon', backOn: 3 }, { leavesOn: '2027-01-09', backOn: '2027-01-08' }]))
    expect(readTimesAway('h1', TODAY)).toEqual([
      { leavesOn: '2027-01-04', backOn: '2027-01-06' },
      { leavesOn: '2027-02-01', backOn: '2027-02-03' },
    ])
    expect(readTimesAway('h2', TODAY)).toEqual([])
    expect(readTimesAway('h3', TODAY)).toEqual([])
  })

  it('Home shows it from a week before leaving, not sooner, and not once gone', () => {
    const at = (leavesOn: string) => leavingSoon([{ leavesOn, backOn: addDays(leavesOn, 2) }], TODAY)
    expect(at(TODAY)).not.toBeNull()
    expect(at('2027-01-12')).not.toBeNull()
    expect(at('2027-01-13')).toBeNull()
    expect(at('2027-01-04')).toBeNull()
  })

  it('is planned under More, says when the person is back, and can be removed', async () => {
    renderApp(createFakeServices({ signedIn: true, household: true }).services, '/more')
    const yours = await screen.findByRole('navigation', { name: 'Just for you' })
    fireEvent.click(within(yours).getByRole('link', { name: /^Time away Nothing planned/ }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Time away' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Leaving on'), { target: { value: fromToday(3) } })
    fireEvent.change(screen.getByLabelText('Days away'), { target: { value: '4' } })
    expect(screen.getByText(/^Back on /)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    const planned = screen.getByRole('heading', { name: 'Planned' }).closest('section')!
    expect(within(planned).getByText(/ · 4 days$/)).toBeInTheDocument()
    expect(readTimesAway('h1')).toEqual([{ leavesOn: fromToday(3), backOn: fromToday(7) }])
    // The same one twice, or a day already past, is refused with a reason.
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(screen.getByText('This time away is already planned.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Leaving on'), { target: { value: fromToday(-1) } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(screen.getByText('Pick today or a later day.')).toBeInTheDocument()
    fireEvent.click(within(planned).getByRole('button', { name: /^Remove the time away from / }))
    expect(within(planned).getByText('Nothing planned')).toBeInTheDocument()
    expect(readTimesAway('h1')).toEqual([])
  })
})

describe('time away: on Home', () => {
  const food = () => [
    { id: 'beef', name: 'Ground beef', category: 'meat' as const, expiresOn: fromToday(1), expiryEstimated: true },
    { id: 'cream', name: 'Sour cream', category: 'dairy' as const, expiresOn: fromToday(2) },
    { id: 'later', name: 'Ketchup', category: 'condiments' as const, expiresOn: fromToday(60) },
  ]

  it('says what to freeze and what to eat before leaving; Freeze moves it, Undo puts it back', async () => {
    saveTimesAway('h1', [{ leavesOn: fromToday(2), backOn: fromToday(5) }])
    const fake = createFakeServices({ signedIn: true, household: true, items: food() })
    renderApp(fake.services, '/')
    const card = (await screen.findByRole('heading', { name: /^Before you leave on / })).closest('section')!
    expect(within(card).getByText(/^3 days away, back on /)).toBeInTheDocument()
    const freeze = within(card).getByRole('list', { name: 'Put in the freezer' })
    expect(within(freeze).getByText('Ground beef')).toBeInTheDocument()
    const eat = within(card).getByRole('list', { name: 'Eat before you leave' })
    expect(within(eat).getByText('Sour cream')).toBeInTheDocument()
    expect(within(card).queryByText('Ketchup')).not.toBeInTheDocument()
    expect(within(card).getByRole('link', { name: 'Recipes with this food' })).toHaveAttribute('href', '/recipes?use=cream')

    fireEvent.click(within(card).getByRole('button', { name: 'Freeze: Ground beef' }))
    expect(await within(card).findByText('In the freezer: Ground beef.')).toBeInTheDocument()
    expect(fake.state.items.find((i) => i.id === 'beef')!.location).toBe('freezer')
    expect(within(card).queryByRole('list', { name: 'Put in the freezer' })).not.toBeInTheDocument()
    fireEvent.click(within(card).getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(fake.state.items.find((i) => i.id === 'beef')!.location).toBe('fridge'))
    expect(fake.state.items.find((i) => i.id === 'beef')!.expiresOn).toBe(fromToday(1))
    expect(await within(card).findByRole('list', { name: 'Put in the freezer' })).toBeInTheDocument()
  })

  it('leaving today, with nothing at risk, says so; in French too', async () => {
    saveTimesAway('h1', [{ leavesOn: todayIso(), backOn: fromToday(1) }])
    await act(() => i18n.changeLanguage('fr-CA'))
    renderApp(createFakeServices({ signedIn: true, household: true, items: [food()[2]] }).services, '/')
    const card = (await screen.findByRole('heading', { name: 'Avant votre départ aujourd’hui' })).closest('section')!
    expect(within(card).getByText(/^1 jour d’absence, retour le /)).toBeInTheDocument()
    expect(within(card).getByText('Rien ne se gâtera pendant votre absence.')).toBeInTheDocument()
    expect(within(card).getByRole('link', { name: 'Modifier les absences' })).toHaveAttribute('href', '/more/away')
  })

  it('stays hidden more than a week before, and the recipes level has no Freeze', async () => {
    saveTimesAway('h1', [{ leavesOn: fromToday(9), backOn: fromToday(12) }])
    const first = renderApp(createFakeServices({ signedIn: true, household: true, items: food() }).services, '/')
    expect(await screen.findByRole('heading', { name: 'Expiring Soon' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /^Before you leave/ })).not.toBeInTheDocument()
    first.unmount()

    saveTimesAway('h1', [{ leavesOn: fromToday(1), backOn: fromToday(3) }])
    renderApp(createFakeServices({ signedIn: true, household: true, myRole: 'recipes', items: food() }).services, '/')
    const card = (await screen.findByRole('heading', { name: /^Before you leave on / })).closest('section')!
    expect(within(card).getByText('Ground beef')).toBeInTheDocument()
    expect(within(card).queryByRole('button', { name: /^Freeze/ })).not.toBeInTheDocument()
  })
})
