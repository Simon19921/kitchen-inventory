// A slow or dropped connection (review 2026-12-23): nothing saved twice, lost or undone.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { cookedOperations, settle, type CookedChoice } from './lib/cooked'
import { clearMemory } from './lib/memory'
import { ServiceError, type NewItem, type ShoppingItem } from './services/types'
import { createFakeServices, fakeItem, proposedItem } from './test/fakeServices'
import { renderApp } from './test/render'

vi.mock('./lib/photos', async (orig) => ({
  ...(await orig<typeof import('./lib/photos')>()),
  preparePhoto: async (_file: Blob, location: string) => ({ jpegBase64: 'AAAA', location }),
}))

beforeEach(async () => {
  localStorage.clear()
  clearMemory()
  await act(() => i18n.changeLanguage('en'))
  URL.createObjectURL = vi.fn(() => 'blob:1')
  URL.revokeObjectURL = vi.fn()
})

/** Makes calls of `fn` wait; `go()` lets one through, `drop()` makes it fail before reaching the server. */
function slow<A extends unknown[], R>(fn: (...a: A) => Promise<R>) {
  const waiting: { go: () => void; drop: () => void }[] = []
  return {
    waiting,
    call: (...a: A) =>
      new Promise<R>((resolve, reject) => {
        waiting.push({ go: () => void fn(...a).then(resolve, reject), drop: () => reject(new ServiceError('network')) })
      }),
  }
}
const tab = (name: string | RegExp) => fireEvent.click(within(screen.getByRole('navigation')).getByRole('link', { name }))
const line = (id: string, name: string): ShoppingItem => ({ id, name, quantity: null, recipeTitle: null, checked: false, createdAt: '2026-12-18T00:00:00Z' })

describe('leaving the photo review while it saves', () => {
  async function saving() {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.aiItems = [[proposedItem({ name: 'Eggs', canonicalName: 'egg' }), proposedItem({ name: 'Butter', canonicalName: 'butter' })]]
    const add = slow<[string, NewItem & { expiresOn: string | null; expiryEstimated: boolean }], unknown>(fake.services.inventory.add as never)
    fake.services.inventory.add = add.call as never
    renderApp(fake.services, '/scan')
    fireEvent.change(await screen.findByTestId('camera-input'), { target: { files: [new File(['x'], 'p.jpg', { type: 'image/jpeg' })] } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 1 photo' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm 2 items' }))
    await waitFor(() => expect(add.waiting).toHaveLength(1))
    tab('Home')
    return { fake, add }
  }
  async function back() {
    fireEvent.click(await screen.findByRole('link', { name: /^Inventory/ }))
    fireEvent.click((await screen.findAllByRole('link', { name: /Scan/ }))[0])
  }
  const names = (fake: ReturnType<typeof createFakeServices>) => fake.state.items.map((i) => i.name)

  it('a failed save is not shown on the next scan', async () => {
    const { fake, add } = await saving()
    await back()
    await act(async () => add.waiting[0].drop())
    expect(await screen.findByRole('button', { name: 'Confirm 2 items' })).toBeEnabled()
    expect(screen.getByText(/No connection/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Retake photos' }))
    fireEvent.click(screen.getByRole('button', { name: 'Yes, start over' }))
    fake.state.aiItems = [[proposedItem({ name: 'Jam', canonicalName: 'jam' })]]
    fireEvent.change(await screen.findByTestId('camera-input'), { target: { files: [new File(['x'], 'p.jpg', { type: 'image/jpeg' })] } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 1 photo' }))
    expect(await screen.findByRole('button', { name: 'Confirm 1 item' })).toBeInTheDocument()
    expect(screen.queryByText(/No connection/)).not.toBeInTheDocument()
  })

  it('back before the end: Confirm is still going, and nothing is saved twice', async () => {
    const { fake, add } = await saving()
    await back()
    expect(await screen.findByRole('button', { name: 'Confirm 2 items' })).toBeDisabled()
    act(() => add.waiting[0].go())
    await waitFor(() => expect(add.waiting).toHaveLength(2))
    act(() => add.waiting[1].go())
    expect(await screen.findByRole('heading', { level: 1, name: 'Inventory' })).toBeInTheDocument()
    expect(names(fake)).toEqual(['Eggs', 'Butter'])
    // Done: a new scan starts empty.
    fireEvent.click((await screen.findAllByRole('link', { name: /Scan/ }))[0])
    expect(await screen.findByTestId('camera-input')).toBeInTheDocument()
  })

  it('ended while away: the person stays where they are and the scan starts empty', async () => {
    const { fake, add } = await saving()
    act(() => add.waiting[0].go())
    await waitFor(() => expect(add.waiting).toHaveLength(2))
    act(() => add.waiting[1].go())
    await waitFor(() => expect(names(fake)).toEqual(['Eggs', 'Butter']))
    expect(screen.queryByRole('heading', { level: 1, name: 'Inventory' })).not.toBeInTheDocument()
    await back()
    expect(await screen.findByTestId('camera-input')).toBeInTheDocument()
  })

  it('failed while away: only what was not saved is left to confirm, with the reason', async () => {
    const { fake, add } = await saving()
    act(() => add.waiting[0].go())
    await waitFor(() => expect(add.waiting).toHaveLength(2))
    await act(async () => add.waiting[1].drop())
    await back()
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm 1 item' }))
    await waitFor(() => expect(add.waiting).toHaveLength(3))
    act(() => add.waiting[2].go())
    await waitFor(() => expect(names(fake)).toEqual(['Eggs', 'Butter']))
  })
})

it('I made it: a save whose answer got lost is not taken off again', () => {
  const item = fakeItem({ id: 'e', name: 'Eggs', quantity: 10, unit: 'pcs' })
  const row: CookedChoice = { item, include: true, leftText: '6', shownText: '6', shown: 6, tried: [{ left: 6, sent: 6 }] }
  const now = (quantity: number) => [{ ...item, quantity }]
  expect(cookedOperations([row], now(6))).toEqual([])
  // It had not been saved after all: the same save again.
  expect(cookedOperations([row], now(10))).toMatchObject([{ kind: 'update', patch: { quantity: 6 } }])
  // The amount was corrected before trying again.
  expect(cookedOperations([{ ...row, leftText: '5' }], now(6))).toMatchObject([{ patch: { quantity: 5 } }])
  // Another phone had changed it before the first try (8 there, 4 sent).
  expect(cookedOperations([{ ...row, tried: [{ left: 6, sent: 4 }] }], now(4))).toEqual([])
  // It shows up as saved, then the other phone eats one more: nothing else comes off.
  const [known] = settle([row], now(6))
  expect(cookedOperations([known], now(5))).toEqual([])
  // Saved with 6 left, corrected to 5, and that second try failed for real: 5, not 1.
  expect(cookedOperations([{ ...row, leftText: '5', tried: [{ left: 6, sent: 6 }, { left: 5, sent: 5 }] }], now(6))).toMatchObject([{ patch: { quantity: 5 } }])
  expect(settle([known], now(6))[0]).toBe(known)
})

it('clearing a place again before the list caught up still gives everything back with Undo', async () => {
  const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 'p', name: 'Peas', location: 'freezer' }] })
  const clear = fake.services.inventory.clearLocation
  let tries = 0
  fake.services.inventory.clearLocation = async (h, l) => {
    const ids = await clear(h, l)
    if (tries++ === 0) throw new ServiceError('network')
    return ids
  }
  renderApp(fake.services, '/inventory?in=freezer')
  fireEvent.click(await screen.findByRole('button', { name: 'Clear the freezer…' }))
  fireEvent.change(within(screen.getByRole('alertdialog')).getByRole('textbox'), { target: { value: 'Freezer' } })
  const remove = () => fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove 1 item' }))
  remove()
  await within(screen.getByRole('alertdialog')).findByRole('alert')
  remove()
  fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
  await waitFor(() => expect(fake.state.items.map((i) => i.name)).toEqual(['Peas']))
})

it('clearing a place whose answer got lost still offers Undo', async () => {
  const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 'p', name: 'Peas', location: 'freezer' }, { id: 'm', name: 'Milk', location: 'fridge' }] })
  const clear = fake.services.inventory.clearLocation
  fake.services.inventory.clearLocation = async (h, l) => {
    const ids = await clear(h, l)
    ids.forEach((id) => fake.remoteChange({ type: 'remove', id }))
    throw new ServiceError('network')
  }
  renderApp(fake.services, '/inventory?in=freezer')
  fireEvent.click(await screen.findByRole('button', { name: 'Clear the freezer…' }))
  fireEvent.change(within(screen.getByRole('alertdialog')).getByRole('textbox'), { target: { value: 'Freezer' } })
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove 1 item' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
  await waitFor(() => expect(fake.state.items.map((i) => i.name).sort()).toEqual(['Milk', 'Peas']))
})

describe('the shopping list on a slow connection', () => {
  function list(...lines: ShoppingItem[]) {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.shoppingItems = lines
    return fake
  }

  it('the next item typed before the answer stays', async () => {
    const fake = list()
    const add = slow(fake.services.shopping.add)
    fake.services.shopping.add = add.call
    renderApp(fake.services, '/list')
    const box = await screen.findByRole('combobox', { name: 'Add an item' }).catch(() => screen.getByRole('textbox', { name: 'Add an item' }))
    fireEvent.change(box, { target: { value: 'milk' } })
    fireEvent.submit(box.closest('form')!)
    fireEvent.change(box, { target: { value: 'coffee filters' } })
    act(() => add.waiting[0].go())
    expect(await screen.findByRole('checkbox', { name: /milk/ })).toBeInTheDocument()
    expect(box).toHaveValue('coffee filters')
  })

  it('the bin tapped twice removes once, with one Undo', async () => {
    const fake = list(line('m', 'Milk'))
    const remove = slow(fake.services.shopping.remove)
    fake.services.shopping.remove = remove.call
    renderApp(fake.services, '/list')
    const bin = await screen.findByRole('button', { name: 'Remove Milk' })
    fireEvent.click(bin)
    expect(bin).toBeDisabled()
    fireEvent.click(bin)
    expect(remove.waiting).toHaveLength(1)
    act(() => remove.waiting[0].go())
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(fake.state.shoppingItems.map((i) => i.name)).toEqual(['Milk']))
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
  })

  it('a removal that fails gives the bin back', async () => {
    const fake = list(line('m', 'Milk'))
    const remove = slow(fake.services.shopping.remove)
    fake.services.shopping.remove = remove.call
    renderApp(fake.services, '/list')
    const bin = await screen.findByRole('button', { name: 'Remove Milk' })
    fireEvent.click(bin)
    await act(async () => remove.waiting[0].drop())
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(bin).toBeEnabled()
  })

  it('a tick that fails does not bring back a line the other phone removed', async () => {
    const fake = list(line('m', 'Milk'), line('b', 'Bread'))
    const update = slow(fake.services.shopping.update)
    fake.services.shopping.update = update.call
    renderApp(fake.services, '/list')
    fireEvent.click(await screen.findByRole('checkbox', { name: /Milk/ }))
    act(() => fake.remoteShoppingChange({ type: 'remove', id: 'm' }))
    await act(async () => update.waiting[0].drop())
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: /Milk/ })).not.toBeInTheDocument()
    // Still there: only the tick goes back.
    fireEvent.click(screen.getByRole('checkbox', { name: /Bread/ }))
    await act(async () => update.waiting[1].drop())
    expect(screen.getByRole('checkbox', { name: /Bread/ })).not.toBeChecked()
  })
})

it('a new food saved after going to another tab leaves the person there', async () => {
  const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 'm', name: 'Milk' }] })
  const add = slow(fake.services.inventory.add)
  fake.services.inventory.add = add.call
  renderApp(fake.services, '/inventory')
  fireEvent.click(await screen.findByRole('link', { name: 'Add item' }))
  const name = await screen.findByLabelText('Name')
  fireEvent.change(name, { target: { value: 'Eggs' } })
  fireEvent.submit(name.closest('form')!)
  await waitFor(() => expect(add.waiting).toHaveLength(1))
  tab('List')
  act(() => add.waiting[0].go())
  await waitFor(() => expect(fake.state.items).toHaveLength(2))
  expect(await screen.findByRole('heading', { level: 1, name: 'Shopping List' })).toBeInTheDocument()
})
