// Changing a line of the shopping list while the other phone changes the list too.
import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import type { ShoppingItem } from './services/types'
import { createFakeServices } from './test/fakeServices'
import { renderApp } from './test/render'

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})

const line = (id: string, name: string, quantity: string | null = null): ShoppingItem => ({
  id, name, quantity, recipeTitle: null, checked: false, createdAt: `2026-12-18T00:00:0${id}Z`,
})

async function open(...lines: ShoppingItem[]) {
  const fake = createFakeServices({ signedIn: true, household: true })
  fake.state.shoppingItems = lines
  renderApp(fake.services, '/list')
  fireEvent.click(await screen.findByRole('button', { name: `Change ${lines[0].name} on the list` }))
  const form = screen.getByRole('form', { name: lines[0].name })
  const type = (label: string, value: string) => fireEvent.change(within(form).getByLabelText(label), { target: { value } })
  const save = () => fireEvent.click(within(form).getByRole('button', { name: 'Save' }))
  /** The other phone changes the line: the server has it, and this phone hears of it. */
  const remote = (patch: Partial<ShoppingItem>) => act(() => fake.remoteShoppingChange({ type: 'upsert', item: { ...lines[0], ...patch } }))
  return { fake, form, type, save, remote }
}

describe('a line open while the list changes', () => {
  it('saves only what was changed here', async () => {
    const { fake, type, save, remote } = await open(line('1', 'Milk', '2 L'))
    remote({ name: 'Skim milk' })
    type('Amount', '4 L')
    save()
    await waitFor(() => expect(fake.state.shoppingItems[0]).toMatchObject({ name: 'Skim milk', quantity: '4 L' }))
  })

  it('nothing changed: closes without writing over the other phone', async () => {
    const { fake, save, remote } = await open(line('1', 'Milk', '2 L'))
    remote({ quantity: '1 L' })
    save()
    await waitFor(() => expect(screen.queryByRole('form')).not.toBeInTheDocument())
    expect(fake.state.shoppingItems[0].quantity).toBe('1 L')
  })

  it('ticked on the other phone: the form and what is typed stay', async () => {
    const { fake, form, type, save, remote } = await open(line('1', 'Milk', '2 L'), line('2', 'Eggs'))
    type('Amount', '4 L')
    remote({ checked: true })
    expect(form).toBeInTheDocument()
    expect(within(form).getByLabelText('Amount')).toHaveValue('4 L')
    save()
    await waitFor(() => expect(fake.state.shoppingItems.find((i) => i.id === '1')).toMatchObject({ quantity: '4 L', checked: true }))
    expect(await screen.findByRole('button', { name: 'In the cart (1)' })).toBeInTheDocument()
  })

  it('removed on the other phone: the form closes and says so', async () => {
    const { fake } = await open(line('1', 'Milk'), line('2', 'Eggs'))
    act(() => fake.remoteShoppingChange({ type: 'remove', id: '1' }))
    expect(screen.queryByRole('form')).not.toBeInTheDocument()
    expect(screen.getByText('Removed from the list on another phone: Milk.').closest('[role="status"]')).not.toBeNull()
  })

  it('removed before this phone heard of it: Save says so too', async () => {
    const { fake, type, save } = await open(line('1', 'Milk'))
    fake.state.shoppingItems = []
    type('Amount', '4 L')
    save()
    expect(await screen.findByText('Removed from the list on another phone: Milk.')).toBeInTheDocument()
  })

  it('taken off from here: not said to be the other phone', async () => {
    const { form } = await open(line('1', 'Milk'))
    fireEvent.click(within(form).getByRole('button', { name: 'Remove Milk' }))
    expect(await screen.findByText('Removed: Milk.')).toBeInTheDocument()
    expect(screen.queryByText(/on another phone/)).not.toBeInTheDocument()
  })

  it('renamed to a line already to buy: said, and the form stays open', async () => {
    const { fake, form, type, save } = await open(line('1', 'Milk'), line('2', 'Eggs'))
    type('Add an item', 'eggs')
    save()
    expect(await within(form).findByRole('alert')).toHaveTextContent('Already on the list: Eggs.')
    expect(fake.state.shoppingItems.map((i) => i.name)).toEqual(['Milk', 'Eggs'])
  })
})
