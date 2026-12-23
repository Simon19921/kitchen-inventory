// "Opened on" in the item form and "½ left" on the inventory row (owner request 2026-12-22).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { buildExport } from './lib/exportData'
import { unitFromText } from './lib/inventory'
import { photoOperations, type ReviewItem } from './lib/proposals'
import { ServiceError } from './services/types'
import { createFakeServices, fakeItem } from './test/fakeServices'
import { renderApp } from './test/render'

const signedIn = { signedIn: true, household: true }
// Cheddar keeps 180 days in the fridge, 21 once opened.
const cheese = { id: 'cheese', name: 'Cheddar', category: 'dairy' as const, quantity: 1, unit: 'block', expiresOn: '2027-05-01', expiryEstimated: true }

function setOnline(value: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => value })
  act(() => {
    window.dispatchEvent(new Event(value ? 'online' : 'offline'))
  })
}

beforeEach(async () => {
  vi.useFakeTimers({ now: new Date(2026, 11, 22, 12, 0), toFake: ['Date'] })
  localStorage.clear()
  setOnline(true)
  await act(() => i18n.changeLanguage('en'))
})

afterEach(() => {
  vi.useRealTimers()
  setOnline(true)
})

const open = async (name: string) => {
  fireEvent.click(await screen.findByRole('button', { name: `Used or thrown out: ${name}` }))
  return screen.getByRole('group', { name: `Used or thrown out: ${name}` })
}
const choices = (group: HTMLElement) => within(group).getAllByRole('button').map((b) => b.textContent)

describe('“½ left” on a row', () => {
  it('halves the amount, marks a single package opened, and Undo puts it all back', async () => {
    const fake = createFakeServices({ ...signedIn, items: [cheese] })
    renderApp(fake.services, '/inventory')
    const group = await open('Cheddar')
    expect(choices(group)).toEqual(['½ left', 'Used it all', 'Threw it out'])
    fireEvent.click(within(group).getByRole('button', { name: '½ left' }))
    expect(await screen.findByText('Half left: Cheddar')).toBeInTheDocument()
    expect(fake.state.items[0]).toMatchObject({ quantity: 0.5, openedOn: '2026-12-22', expiresOn: '2027-01-12', expiryEstimated: true })
    expect(fake.state.outcomes).toEqual({ used: 0, thrown: 0 })
    expect(screen.queryByRole('group', { name: 'Used or thrown out: Cheddar' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Used or thrown out: Cheddar' })).toHaveFocus()

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await screen.findByText('Cheddar: undone.')).toBeInTheDocument()
    expect(fake.state.items[0]).toMatchObject({ quantity: 1, openedOn: null, expiresOn: '2027-05-01', expiryEstimated: true })
  })

  it.each([
    ['the amount', { quantity: 3 }],
    ['the opened day', { openedOn: '2026-12-20' }],
    ['the date', { expiresOn: '2026-12-25', expiryEstimated: false }],
  ])('Undo of a half changes nothing once another phone changed %s, and says so', async (_what, change) => {
    const fake = createFakeServices({ ...signedIn, items: [cheese] })
    renderApp(fake.services, '/inventory')
    fireEvent.click(within(await open('Cheddar')).getByRole('button', { name: '½ left' }))
    await screen.findByText('Half left: Cheddar')
    const theirs = { ...fake.state.items[0], ...change }
    fake.state.items = [theirs]
    act(() => fake.remoteChange({ type: 'upsert', item: theirs }))
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await screen.findByText('Cheddar was changed since, so nothing was undone.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
    expect(fake.state.items[0]).toEqual(theirs)
  })

  it('closing one that can’t be undone leaves the Undo of the food before it', async () => {
    const fake = createFakeServices({ ...signedIn, items: [cheese, { id: 'milk', name: 'Milk', quantity: 1, unit: 'L' }] })
    renderApp(fake.services, '/inventory')
    fireEvent.click(within(await open('Milk')).getByRole('button', { name: 'Used it all' }))
    await screen.findByRole('button', { name: 'Undo' })
    fireEvent.click(within(await open('Cheddar')).getByRole('button', { name: '½ left' }))
    await screen.findByText('Half left: Cheddar')
    const theirs = { ...fake.state.items.find((i) => i.id === 'cheese')!, quantity: 3 }
    fake.state.items = fake.state.items.map((i) => (i.id === 'cheese' ? theirs : i))
    act(() => fake.remoteChange({ type: 'upsert', item: theirs }))
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await screen.findByText('Cheddar was changed since, so nothing was undone.')
    fireEvent.click(screen.getByRole('button', { name: i18n.t('inventory.finishedClose') }))
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(fake.state.items.map((i) => i.name)).toContain('Milk'))
  })

  it('never makes food keep longer: it was opened some day before', async () => {
    // Hummus counts a week from the day added; opened today, it would be a week from now.
    const fake = createFakeServices({ ...signedIn, items: [{ id: 'h', name: 'Hummus', category: 'other', quantity: 1, unit: 'tub', expiresOn: '2026-12-24', expiryEstimated: true, addedAt: '2026-12-17T12:00:00Z' }] })
    renderApp(fake.services, '/inventory')
    fireEvent.click(within(await open('Hummus')).getByRole('button', { name: '½ left' }))
    expect(await screen.findByText('Half left: Hummus')).toBeInTheDocument()
    expect(fake.state.items[0]).toMatchObject({ quantity: 0.5, openedOn: '2026-12-22', expiresOn: '2026-12-24', expiryEstimated: true })
  })

  it('several foods finished one after the other: Undo brings each of them back, the last one first', async () => {
    const fake = createFakeServices({ ...signedIn, items: [cheese, { id: 'eggs', name: 'Eggs' }, { id: 'ham', name: 'Ham' }] })
    renderApp(fake.services, '/inventory')
    for (const name of ['Eggs', 'Ham', 'Cheddar']) {
      fireEvent.click(within(await open(name)).getByRole('button', { name: 'Used it all' }))
      await screen.findByText(`${name}: used it all.`)
    }
    expect(fake.state.items).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await screen.findByText('Ham: used it all.')
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await screen.findByText('Eggs: used it all.')
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await screen.findByText('Eggs is back.')).toBeInTheDocument()
    expect(fake.state.items.map((i) => i.name).sort()).toEqual(['Cheddar', 'Eggs', 'Ham'])
  })

  it('leaves the opened day alone for weights and for more than one', async () => {
    const fake = createFakeServices({
      ...signedIn,
      items: [{ id: 'a', name: 'Flour', quantity: 1, unit: 'kg' }, { id: 'b', name: 'Eggs', quantity: 12, unit: null }],
    })
    renderApp(fake.services, '/inventory')
    for (const [name, left] of [['Flour', 0.5], ['Eggs', 6]] as const) {
      fireEvent.click(within(await open(name)).getByRole('button', { name: '½ left' }))
      expect(await screen.findByText(`Half left: ${name}`)).toBeInTheDocument()
      expect(fake.state.items.find((i) => i.name === name)).toMatchObject({ quantity: left, openedOn: null })
    }
  })

  it('is not offered without an amount to halve', async () => {
    const fake = createFakeServices({ ...signedIn, items: [{ name: 'Salt' }, { name: 'Zero', quantity: 0 }, { name: 'Pinch', quantity: 0.01, unit: 'g' }] })
    renderApp(fake.services, '/inventory')
    for (const name of ['Salt', 'Zero', 'Pinch']) expect(choices(await open(name))).toEqual(['Used it all', 'Threw it out'])
  })

  it('the row button and Escape close the choices; no button offline', async () => {
    const fake = createFakeServices({ ...signedIn, items: [cheese] })
    renderApp(fake.services, '/inventory')
    const group = await open('Cheddar')
    const closer = screen.getByRole('button', { name: 'Cancel: Cheddar' })
    expect(closer).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(closer)
    expect(group).not.toBeInTheDocument()

    fireEvent.keyDown(within(await open('Cheddar')).getByRole('button', { name: '½ left' }), { key: 'Escape' })
    expect(screen.queryByRole('group', { name: 'Used or thrown out: Cheddar' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Used or thrown out: Cheddar' })).toHaveFocus()
    expect(fake.state.items[0].quantity).toBe(1)

    setOnline(false)
    expect(screen.queryByRole('button', { name: /^Used or thrown out/ })).not.toBeInTheDocument()
  })

  it('in French', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    const fake = createFakeServices({ ...signedIn, items: [cheese] })
    renderApp(fake.services, '/inventory')
    fireEvent.click(await screen.findByRole('button', { name: 'Utilisé ou jeté\u00a0: Cheddar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Reste ½' }))
    expect(await screen.findByText(/Il en reste la moitié/)).toBeInTheDocument()
    expect(fake.state.items[0]).toMatchObject({ quantity: 0.5, openedOn: '2026-12-22' })
  })
})

describe('“Opened on” in the item form', () => {
  it('offline, “Opened today” and “Not opened” stay, dimmed like the other controls', async () => {
    const fake = createFakeServices({ ...signedIn, items: [cheese] })
    renderApp(fake.services, '/inventory/cheese')
    const button = await screen.findByRole('button', { name: 'Opened today' })
    fireEvent.click(button)
    const undo = screen.getByRole('button', { name: 'Not opened' })
    setOnline(false)
    expect(undo).toBeDisabled()
    expect(undo).toHaveClass('disabled:opacity-50')
    expect(screen.getByRole('heading', { level: 1, name: 'Edit item' })).toBeInTheDocument()
    setOnline(true)
    fireEvent.click(undo)
    setOnline(false)
    const again = screen.getByRole('button', { name: 'Opened today' })
    expect(again).toBeDisabled()
    expect(again).toHaveClass('disabled:opacity-50')
  })

  it('“Opened today” shows the day and the new estimate, and saves only that', async () => {
    const fake = createFakeServices({ ...signedIn, items: [cheese] })
    const update = vi.spyOn(fake.services.inventory, 'update')
    renderApp(fake.services, '/inventory/cheese')
    fireEvent.click(await screen.findByRole('button', { name: 'Opened today' }))
    const field = screen.getByLabelText('Opened on')
    expect(field).toHaveValue('2026-12-22')
    expect(field).toHaveAttribute('max', '2026-12-22')
    await waitFor(() => expect(field).toHaveFocus())
    expect(screen.getByText('Once opened, keeps about 3 weeks in the fridge.')).toBeInTheDocument()
    expect(screen.getByLabelText('Expiry date')).toHaveValue('2027-01-12')
    // A day to come is not taken.
    fireEvent.change(field, { target: { value: '2027-01-05' } })
    expect(field).toHaveValue('2026-12-22')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(fake.state.items[0].openedOn).toBe('2026-12-22'))
    expect(update.mock.calls[0][1]).toEqual({ openedOn: '2026-12-22', expiresOn: '2027-01-12', expiryEstimated: true })
  })

  it('“Not opened” clears it and keeps the focus on the button that comes back', async () => {
    const fake = createFakeServices({ ...signedIn, items: [{ ...cheese, openedOn: '2026-12-01', expiresOn: '2026-12-22' }] })
    renderApp(fake.services, '/inventory/cheese')
    fireEvent.click(await screen.findByRole('button', { name: 'Not opened' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Opened today' })).toHaveFocus())
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(fake.state.items[0].openedOn).toBeNull())
    expect(fake.state.items[0].expiresOn! > '2026-12-22').toBe(true)
  })

  it('a new opened item gets the sooner estimate', async () => {
    const fake = createFakeServices(signedIn)
    renderApp(fake.services, '/inventory/new?in=pantry')
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Cereal' } })
    fireEvent.click(screen.getByRole('button', { name: 'Opened today' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add to inventory' }))
    await waitFor(() => expect(fake.state.items).toMatchObject([{ openedOn: '2026-12-22', expiresOn: '2027-02-20', expiryEstimated: true }]))
  })

  it('offers the sooner date when the person’s own date is later', async () => {
    const fake = createFakeServices({ ...signedIn, items: [{ ...cheese, expiryEstimated: false }] })
    renderApp(fake.services, '/inventory/cheese')
    fireEvent.click(await screen.findByRole('button', { name: 'Opened today' }))
    expect(screen.getByLabelText('Expiry date')).toHaveValue('2027-05-01')
    fireEvent.click(screen.getByRole('button', { name: 'Use Jan 12' }))
    expect(screen.getByLabelText('Expiry date')).toHaveValue('2027-01-12')
    expect(screen.getByLabelText('Expiry date')).toHaveFocus()
    expect(screen.queryByRole('button', { name: /^Use / })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(fake.state.items[0]).toMatchObject({ expiresOn: '2027-01-12', expiryEstimated: false, openedOn: '2026-12-22' }))
  })

  it('is not offered in the freezer', async () => {
    renderApp(createFakeServices(signedIn).services, '/inventory/new?in=freezer')
    await screen.findByLabelText('Name')
    expect(screen.queryByRole('button', { name: 'Opened today' })).not.toBeInTheDocument()
  })

  it('an item cached by an older app (no opened day) is not opened, and saving sends no change for it', async () => {
    const fake = createFakeServices({ ...signedIn, items: [{ ...cheese, openedOn: undefined }] })
    const update = vi.spyOn(fake.services.inventory, 'update')
    renderApp(fake.services, '/inventory/cheese')
    expect(await screen.findByRole('button', { name: 'Opened today' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(update).toHaveBeenCalled())
    expect(update.mock.calls[0][1]).toEqual({ quantity: 2 })
  })
})

describe('one package opened out of several (evening walkthrough 2026-12-23)', () => {
  const beans = { id: 'beans', name: 'Kidney beans', category: 'canned' as const, location: 'pantry' as const, quantity: 4, unit: 'can', expiresOn: '2028-06-01', expiryEstimated: true }
  const openToday = async () => fireEvent.click(await screen.findByRole('button', { name: 'Opened today' }))
  const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }))

  it('the others stay closed with their date, and the form says so', async () => {
    const fake = createFakeServices({ ...signedIn, items: [beans] })
    renderApp(fake.services, '/inventory/beans')
    await openToday()
    expect(screen.getByText('One is opened; the other 3 stay closed and keep their date.')).toBeInTheDocument()
    expect(screen.getByLabelText('Expiry date')).toHaveValue('2026-12-25')
    save()
    await waitFor(() => expect(fake.state.items).toHaveLength(2))
    expect(fake.state.items.find((i) => i.id === 'beans')).toMatchObject({ quantity: 3, openedOn: null, expiresOn: '2028-06-01', location: 'pantry' })
    expect(fake.state.items.find((i) => i.id !== 'beans')).toMatchObject({ name: 'Kidney beans', quantity: 1, unit: 'can', openedOn: '2026-12-22', expiresOn: '2026-12-25' })
  })

  it('a new place and a typed date are for the opened one; a corrected amount is for all', async () => {
    const fake = createFakeServices({ ...signedIn, items: [beans] })
    renderApp(fake.services, '/inventory/beans')
    await openToday()
    fireEvent.click(screen.getByRole('radio', { name: 'Fridge' }))
    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '3' } })
    fireEvent.change(screen.getByLabelText('Expiry date'), { target: { value: '2026-12-24' } })
    expect(screen.getByText('One is opened; the other 2 stay closed and keep their date.')).toBeInTheDocument()
    save()
    await waitFor(() => expect(fake.state.items).toHaveLength(2))
    expect(fake.state.items.find((i) => i.id === 'beans')).toMatchObject({ quantity: 2, location: 'pantry', openedOn: null, expiresOn: '2028-06-01' })
    expect(fake.state.items.find((i) => i.id !== 'beans')).toMatchObject({ quantity: 1, location: 'fridge', openedOn: '2026-12-22', expiresOn: '2026-12-24', expiryEstimated: false })
  })

  it('refused by the server: nothing is taken, even when the form was left meanwhile', async () => {
    const fake = createFakeServices({ ...signedIn, items: [beans] })
    let refuse = () => {}
    vi.spyOn(fake.services.inventory, 'openOne').mockImplementationOnce(() => new Promise((_, no) => (refuse = () => no(new ServiceError('unknown')))))
    renderApp(fake.services, '/inventory/beans')
    await openToday()
    save()
    await waitFor(() => expect(fake.services.inventory.openOne).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('link', { name: 'Recipes' }))
    await act(async () => refuse())
    expect(fake.state.items).toMatchObject([{ id: 'beans', quantity: 4, openedOn: null }])
  })

  it('an answer lost on the way: saving again takes one, not two', async () => {
    const fake = createFakeServices({ ...signedIn, items: [beans] })
    renderApp(fake.services, '/inventory/beans')
    await openToday()
    fake.state.lostAnswers = 1
    fake.state.noReads = true
    save()
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    fake.state.noReads = false
    save()
    await waitFor(() => expect(fake.state.items).toHaveLength(2))
    expect(fake.state.items.map((i) => i.quantity).sort()).toEqual([1, 3])
  })

  it('an answer lost, then the form changed: still four cans, with what was changed', async () => {
    const fake = createFakeServices({ ...signedIn, items: [beans] })
    renderApp(fake.services, '/inventory/beans')
    await openToday()
    fake.state.lostAnswers = 1
    fake.state.noReads = true
    save()
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    fake.state.noReads = false
    fireEvent.click(screen.getByRole('radio', { name: 'Fridge' }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Black beans' } })
    save()
    await waitFor(() => expect(fake.state.items.map((i) => i.name)).toEqual(['Black beans', 'Black beans']))
    expect(fake.state.items.find((i) => i.id === 'beans')).toMatchObject({ quantity: 3, location: 'pantry', openedOn: null })
    expect(fake.state.items.find((i) => i.id !== 'beans')).toMatchObject({ quantity: 1, location: 'fridge', openedOn: '2026-12-22' })
  })

  it('an amount corrected after a lost answer is saved, or the form says it isn’t; so is the first amount put back', async () => {
    const fake = createFakeServices({ ...signedIn, items: [beans] })
    renderApp(fake.services, '/inventory/beans')
    await openToday()
    const amount = (value: string) => fireEvent.change(screen.getByLabelText('Quantity'), { target: { value } })
    const closed = () => fake.state.items.find((i) => i.id === 'beans')!.quantity
    // Saved, no answer, the list can't be read.
    amount('6')
    fake.state.lostAnswers = 1
    fake.state.noReads = true
    save()
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(closed()).toBe(5)
    // This one never arrives, but the list can be read: not taken for saved.
    fake.state.noReads = false
    amount('8')
    fake.state.writesBeforeFailure = 0
    save()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled())
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(closed()).toBe(5)
    amount('4')
    save()
    await waitFor(() => expect(closed()).toBe(3))
    expect(fake.state.items).toHaveLength(2)
  })

  it('a lost answer with the list readable again: saved, no error', async () => {
    const fake = createFakeServices({ ...signedIn, items: [beans] })
    // Dates and times come back as the database writes them.
    const list = fake.services.inventory.list
    vi.spyOn(fake.services.inventory, 'list').mockImplementation(async (h) => (await list(h)).map((i) => ({ ...i, addedAt: i.addedAt.replace('.000Z', '+00:00') })))
    renderApp(fake.services, '/inventory/beans')
    await openToday()
    fake.state.lostAnswers = 1
    save()
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument())
    expect(fake.state.items.map((i) => i.quantity).sort()).toEqual([1, 3])
  })

  it.each([1, 3])('what the other phone changed meanwhile stays: its name and place (%i left)', async (quantity) => {
    const fake = createFakeServices({ ...signedIn, items: [beans] })
    renderApp(fake.services, '/inventory/beans')
    await openToday()
    act(() => {
      fake.state.items[0] = { ...fake.state.items[0], quantity, name: 'Red beans', location: 'fridge' }
      fake.remoteChange({ type: 'upsert', item: fake.state.items[0] })
    })
    save()
    await waitFor(() => expect(fake.state.items.some((i) => i.openedOn)).toBe(true))
    expect(fake.state.items).toHaveLength(quantity === 1 ? 1 : 2)
    for (const i of fake.state.items) expect(i).toMatchObject({ name: 'Red beans', location: 'fridge' })
  })

  it('the other phone bought more meanwhile: only one is opened', async () => {
    const fake = createFakeServices({ ...signedIn, items: [{ ...beans, quantity: 1 }] })
    renderApp(fake.services, '/inventory/beans')
    await openToday()
    act(() => {
      fake.state.items[0] = { ...fake.state.items[0], quantity: 4 }
      fake.remoteChange({ type: 'upsert', item: fake.state.items[0] })
    })
    save()
    await waitFor(() => expect(fake.state.items).toHaveLength(2))
    expect(fake.state.items.find((i) => i.id === 'beans')).toMatchObject({ quantity: 3, openedOn: null })
    expect(fake.state.items.find((i) => i.id !== 'beans')).toMatchObject({ quantity: 1, openedOn: '2026-12-22' })
  })

  it('renamed and opened at once: the date shown is the one saved', async () => {
    const fake = createFakeServices({ ...signedIn, items: [{ ...cheese, quantity: 3, unit: 'pack', addedAt: '2026-12-22T10:00:00Z' }] })
    renderApp(fake.services, '/inventory/cheese')
    await openToday()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Smoked salmon' } })
    const shown = (screen.getByLabelText('Expiry date') as HTMLInputElement).value
    save()
    await waitFor(() => expect(fake.state.items).toHaveLength(2))
    expect(fake.state.items.find((i) => i.openedOn)).toMatchObject({ name: 'Smoked salmon', expiresOn: shown })
  })

  it('the other phone used all but one meanwhile: that one is the one opened', async () => {
    const fake = createFakeServices({ ...signedIn, items: [beans] })
    renderApp(fake.services, '/inventory/beans')
    await openToday()
    act(() => {
      fake.state.items[0] = { ...fake.state.items[0], quantity: 1 }
      fake.remoteChange({ type: 'upsert', item: fake.state.items[0] })
    })
    save()
    await waitFor(() => expect(fake.state.items).toMatchObject([{ id: 'beans', quantity: 1, openedOn: '2026-12-22', expiresOn: '2026-12-25' }]))
  })

  it('pieces of one food and a single package are opened as they are', async () => {
    const fake = createFakeServices({ ...signedIn, items: [{ ...cheese, quantity: 8, unit: 'slice' }] })
    renderApp(fake.services, '/inventory/cheese')
    await openToday()
    expect(screen.queryByText(/stay closed|stays closed/)).not.toBeInTheDocument()
    save()
    await waitFor(() => expect(fake.state.items).toMatchObject([{ quantity: 8, openedOn: '2026-12-22' }]))
  })

  it('French shows the unit in French and keeps the one stored', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    const fake = createFakeServices({ ...signedIn, items: [beans] })
    const update = vi.spyOn(fake.services.inventory, 'update')
    renderApp(fake.services, '/inventory/beans')
    expect(await screen.findByLabelText('Unité')).toHaveValue('conserve')
    fireEvent.change(screen.getByLabelText('Quantité'), { target: { value: '5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(update).toHaveBeenCalled())
    expect(update.mock.calls[0][1]).toEqual({ quantity: 5 })
    expect(unitFromText('pots', 'tub', 'fr-CA')).toBe('tub')
    expect(unitFromText('Bouteilles', 'can', 'fr-CA')).toBe('bottle')
    expect(unitFromText('gousses', null, 'fr-CA')).toBe('gousses')
    // A box or a can, a jar or a tub: kept as typed, so more of it still adds up.
    expect(unitFromText('boîte', 'can', 'fr-CA')).toBe('boîte')
    expect(unitFromText('pots', null, 'fr-CA')).toBe('pots')
    expect(unitFromText('unités', null, 'fr-CA')).toBe('pcs')
    expect(unitFromText('cans', 'can', 'en')).toBe('cans')
  })
})

describe('opened food elsewhere', () => {
  it('is in the exported data', async () => {
    const fake = createFakeServices({ ...signedIn, items: [{ ...cheese, openedOn: '2026-12-20' }] })
    const data = await buildExport(fake.services, { household: fake.state.mine!.household, members: [] })
    expect(data.inventory[0]).toMatchObject({ openedOn: '2026-12-20' })
  })

  it('bought food tops up an opened item and keeps its day, wherever it is now', () => {
    const inventory = [fakeItem({ ...cheese, openedOn: '2026-12-20' })]
    const bought = (location: 'fridge' | 'pantry') =>
      ({ key: 'k', include: true, answered: true, bought: true, matchId: 'cheese', name: 'Cheddar', quantity: 1, unit: 'block', location }) as ReviewItem
    expect(photoOperations([bought('fridge')], inventory)[0]).toMatchObject({ patch: { quantity: 2 } })
    expect(photoOperations([bought('fridge')], inventory)[0]).not.toHaveProperty('patch.openedOn')
    // Moved on another phone during the review: it stays there.
    expect(photoOperations([bought('pantry')], inventory)[0]).toEqual({ kind: 'update', source: 'k', id: 'cheese', patch: { quantity: 2, unit: 'block' }, base: 1 })
  })

  it('a can or carton opened in the pantry counts the time in the fridge, and says to keep it there', async () => {
    const fake = createFakeServices({ ...signedIn, items: [{ id: 'broth', name: 'Chicken broth', category: 'canned', location: 'pantry', quantity: 1, unit: 'carton', expiresOn: '2028-12-21', expiryEstimated: true }] })
    renderApp(fake.services, '/inventory/broth')
    fireEvent.click(await screen.findByRole('button', { name: 'Opened today' }))
    expect(screen.getByText('Once opened, keep it in the fridge: about 3 days.')).toBeInTheDocument()
    expect(screen.getByLabelText('Expiry date')).toHaveValue('2026-12-25')
  })
})
