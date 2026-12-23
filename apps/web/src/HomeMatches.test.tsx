// What is at home, opened on the shopping list page (owner request 2026-12-23): change or finish a
// food there, or count it only under its own name ("Pain fesse" is not "Pain").
import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { createFakeServices, proposedChange } from './test/fakeServices'
import { renderApp } from './test/render'
import { ServiceError } from './services/types'

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})

const items = [
  { id: 'pain', name: 'Pain', canonicalName: 'bread', quantity: 0.5, unit: 'bag', location: 'pantry' as const },
  { id: 'fesse', name: 'Pain fesse', canonicalName: 'bread', quantity: 1, unit: null, location: 'freezer' as const },
]
const regulars = [{ id: 'r1', name: 'Pain', quantity: null }]

function setup(options: Parameters<typeof createFakeServices>[0] = {}) {
  const fake = createFakeServices({ signedIn: true, household: true, items, ...options })
  fake.state.regulars = regulars
  return fake
}
type Fake = ReturnType<typeof setup>
const setApart = (fake: Fake, name = 'Pain fesse') => (fake.state.exactFoods = [{ id: 'x1', name }])
const counted = (fake: Fake) => fake.state.exactFoods.map((e) => e.name)

async function regularsCard(title = 'Regulars (1)') {
  const summary = await screen.findByText(title)
  fireEvent.click(summary)
  return summary.closest('section')!
}
/** Opens the "At home" line, then one food in it. */
async function openLine(box: HTMLElement, name: RegExp = /^At home/) {
  const line = await within(box).findByRole('button', { name })
  fireEvent.click(line)
  return line
}
async function openFood(box: HTMLElement, food: RegExp) {
  const row = await within(box).findByRole('button', { name: food })
  fireEvent.click(row)
  return { row, actions: within(box).getByRole('group', { name: /^Pain/ }) }
}
const FESSE = /^Pain fesseFreezer/
const PAIN = /^PainPantry/

describe('the “At home” line of a regular', () => {
  it('opens the foods it is about, with place, amount and date; its own row still edits', async () => {
    renderApp(setup().services, '/list')
    const box = await regularsCard()
    const line = await within(box).findByRole('button', { name: /^At home/ })
    expect(line).toHaveAttribute('aria-expanded', 'false')
    expect(within(box).queryByRole('list', { name: 'Food at home for Pain' })).not.toBeInTheDocument()
    expect(within(box).getByRole('button', { name: 'Change Pain' })).toHaveAccessibleDescription(/^At home: ½ bag \(pantry\) \+ 1 \(freezer\)/)
    fireEvent.click(line)
    expect(line).toHaveAttribute('aria-expanded', 'true')
    const list = within(box).getByRole('list', { name: 'Food at home for Pain' })
    expect(within(list).getByRole('button', { name: PAIN })).toHaveTextContent('Pantry · ½ bag · No expiry date')
    expect(within(list).getByRole('button', { name: FESSE })).toHaveTextContent('Freezer · 1 · No expiry date')
    fireEvent.click(line)
    expect(within(box).queryByRole('list', { name: 'Food at home for Pain' })).not.toBeInTheDocument()
  })

  it('saves an amount; an amount that isn’t one says so; empty is no amount', async () => {
    const fake = setup()
    renderApp(fake.services, '/list')
    const box = await regularsCard()
    await openLine(box)
    const opened = await openFood(box, PAIN)
    const row = opened.row
    let actions = opened.actions
    const field = within(actions).getByLabelText('Amount (bag)')
    expect(field).toHaveValue('0.5')
    fireEvent.change(field, { target: { value: 'lots' } })
    fireEvent.click(within(actions).getByRole('button', { name: 'Save' }))
    expect(within(actions).getByRole('alert')).toBeInTheDocument()
    fireEvent.change(field, { target: { value: '2' } })
    fireEvent.click(within(actions).getByRole('button', { name: 'Save' }))
    expect(await within(box).findByText(/At home: 2 bags \(pantry\)/)).toBeInTheDocument()
    expect(fake.state.items[0].quantity).toBe(2)
    await waitFor(() => expect(row).toHaveFocus())
    ;({ actions } = await openFood(box, PAIN))
    fireEvent.change(within(actions).getByRole('textbox'), { target: { value: '' } })
    fireEvent.click(within(actions).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(fake.state.items[0].quantity).toBeNull())
  })

  it('finishes a food, with Undo', async () => {
    const fake = setup()
    renderApp(fake.services, '/list')
    const box = await regularsCard()
    await openLine(box)
    const { actions } = await openFood(box, FESSE)
    expect(within(actions).getByRole('link', { name: 'Full page' })).toHaveAttribute('href', '/inventory/fesse')
    fireEvent.click(within(actions).getByRole('button', { name: 'Threw it out' }))
    expect(await screen.findByText('Pain fesse: thrown out.')).toBeInTheDocument()
    expect(fake.state.items.map((i) => i.name)).toEqual(['Pain'])
    expect(fake.state.outcomes.thrown).toBe(1)
    const undo = screen.getByRole('button', { name: 'Undo' })
    await waitFor(() => expect(undo).toHaveFocus())
    fireEvent.click(undo)
    expect(await screen.findByText('Pain fesse is back.')).toBeInTheDocument()
    expect(await within(box).findByRole('button', { name: FESSE })).toBeInTheDocument()
  })

  it('Escape closes the opened food and goes back to its row', async () => {
    renderApp(setup().services, '/list')
    const box = await regularsCard()
    await openLine(box)
    const { row, actions } = await openFood(box, PAIN)
    fireEvent.keyDown(within(actions).getByRole('textbox'), { key: 'Escape' })
    expect(within(box).queryByRole('group', { name: 'Pain' })).not.toBeInTheDocument()
    await waitFor(() => expect(row).toHaveFocus())
  })

  it('“Counts only as” leaves that food out, then “Count it again” brings it back', async () => {
    const fake = setup({ items: [{ ...items[0], quantity: 0 }, items[1]] })
    fake.state.regulars = [{ id: 'r1', name: 'Pain', quantity: null }]
    renderApp(fake.services, '/list')
    const box = await regularsCard()
    expect(await within(box).findByText('You have all your regulars at home.')).toBeInTheDocument()
    await openLine(box)
    const { actions } = await openFood(box, FESSE)
    const apart = within(actions).getByRole('button', { name: 'Counts only as Pain fesse' })
    expect(apart).toHaveAccessibleDescription('It then counts only when your list says Pain fesse.')
    fireEvent.click(apart)
    // Only food left out: the line says so, stays open, and the regular is running out.
    expect(within(box).getByRole('button', { name: 'At home, not counted: Pain fesse' })).toHaveAttribute('aria-expanded', 'true')
    expect(within(box).getByRole('button', { name: 'Add the one running out' })).toBeInTheDocument()
    expect(within(box).getByRole('button', { name: 'Change Pain' })).toHaveAccessibleDescription('At home, not counted: Pain fesse')
    await waitFor(() => expect(counted(fake)).toEqual(['Pain fesse']))
    const again = within(box).getByRole('button', { name: 'Count it again' })
    await waitFor(() => expect(again).toHaveFocus())
    fireEvent.click(again)
    await waitFor(() => expect(counted(fake)).toEqual([]))
    expect(within(box).queryByRole('button', { name: /running out/ })).not.toBeInTheDocument()
    await waitFor(() => expect(within(box).getByRole('button', { name: FESSE })).toHaveFocus())
  })

  it('a food named as the list says it is counted, and isn’t offered to be set apart', async () => {
    const fake = setup()
    fake.state.regulars = [{ id: 'r1', name: 'Pain fesse', quantity: null }]
    setApart(fake)
    renderApp(fake.services, '/list')
    const box = await regularsCard()
    await openLine(box)
    const { actions } = await openFood(box, FESSE)
    expect(within(actions).queryByRole('button', { name: /Counts only as/ })).not.toBeInTheDocument()
  })

  it('is remembered by name: the next one bought is left out too', async () => {
    const fake = setup({ items: [items[0]] })
    setApart(fake)
    renderApp(fake.services, '/list')
    const box = await regularsCard()
    expect(await within(box).findByRole('button', { name: /^At home: ½ bag/ })).toBeInTheDocument()
    act(() => fake.remoteChange({ type: 'upsert', item: { ...fake.state.items[0], id: 'new', name: 'Pains fesses', quantity: 6, unit: null } }))
    await openLine(box)
    expect(within(box).getByRole('button', { name: /^At home: ½ bag/ })).toBeInTheDocument()
    expect(within(box).getByRole('list', { name: 'Not counted' })).toHaveTextContent('Pains fesses')
  })

  it('a save that fails puts it back and says why', async () => {
    const fake = setup()
    fake.services.shopping.addExactFood = () => Promise.reject(new ServiceError('network'))
    renderApp(fake.services, '/list')
    const box = await regularsCard()
    await openLine(box)
    const { actions } = await openFood(box, FESSE)
    fireEvent.click(within(actions).getByRole('button', { name: 'Counts only as Pain fesse' }))
    expect(await within(box).findByRole('alert')).toHaveTextContent(i18n.t('errors.network'))
    expect(within(box).queryByRole('list', { name: 'Not counted' })).not.toBeInTheDocument()
    await waitFor(() => expect(within(box).getByRole('button', { name: FESSE })).toHaveFocus())
  })

  it('“Count it again” that fails leaves it out', async () => {
    const fake = setup()
    setApart(fake)
    fake.services.shopping.removeExactFood = () => Promise.reject(new ServiceError('network'))
    renderApp(fake.services, '/list')
    const box = await regularsCard()
    await waitFor(() => expect(within(box).getByRole('button', { name: /^At home: ½ bag/ })).not.toHaveTextContent('freezer'))
    await openLine(box)
    fireEvent.click(within(box).getByRole('button', { name: 'Count it again' }))
    expect(await within(box).findByRole('alert')).toBeInTheDocument()
    expect(within(box).getByRole('list', { name: 'Not counted' })).toHaveTextContent('Pain fesse')
  })

  it('someone on “Recipes and list” can set apart, but not change the inventory', async () => {
    const fake = setup({ myRole: 'recipes' })
    renderApp(fake.services, '/list')
    const box = await regularsCard()
    await openLine(box)
    const { actions } = await openFood(box, FESSE)
    expect(within(actions).queryByRole('textbox')).not.toBeInTheDocument()
    expect(within(actions).queryByRole('button', { name: /Used it all|Threw it out|Save/ })).not.toBeInTheDocument()
    fireEvent.click(within(actions).getByRole('button', { name: 'Counts only as Pain fesse' }))
    await waitFor(() => expect(counted(fake)).toEqual(['Pain fesse']))
  })

  it('offline: readable, nothing can be changed', async () => {
    const two = [...items, { id: 'tranche', name: 'Pain tranché', canonicalName: 'bread', quantity: 1, unit: null }]
    const fake = setup({ items: two })
    setApart(fake)
    renderApp(fake.services, '/list')
    const box = await regularsCard()
    await openLine(box)
    const { actions } = await openFood(box, PAIN)
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
    try {
      act(() => void window.dispatchEvent(new Event('offline')))
      expect(within(actions).getByRole('textbox')).toBeDisabled()
      for (const name of ['Save', 'Used it all', 'Threw it out', 'Counts only as Pain']) {
        const button = within(actions).queryByRole('button', { name })
        if (button) expect(button).toBeDisabled()
      }
      expect(within(box).getByRole('button', { name: 'Count it again' })).toBeDisabled()
      expect(within(box).getByRole('button', { name: /^At home/ })).toBeEnabled()
    } finally {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: true })
    }
  })

  it('uses what the phone kept until the server answers', async () => {
    const fake = setup()
    localStorage.setItem('cache:exact:h1', JSON.stringify([{ id: 'x1', name: 'Pain fesse' }]))
    fake.services.shopping.exactFoods = () => new Promise(() => {})
    renderApp(fake.services, '/list')
    const box = await regularsCard()
    expect(await within(box).findByRole('button', { name: /^At home: ½ bag/ })).not.toHaveTextContent('freezer')
  })

  it('in French', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    renderApp(setup().services, '/list')
    const box = await regularsCard('Habituels (1)')
    await openLine(box, /^À la maison/)
    const { actions } = await openFood(box, /^Pain fesseCongélateur/)
    const apart = within(actions).getByRole('button', { name: 'Compte seulement comme Pain fesse' })
    expect(apart).toHaveAccessibleDescription('Il compte alors seulement si votre liste dit Pain fesse.')
    fireEvent.click(apart)
    expect(within(box).getByRole('list', { name: 'Pas compté' })).toBeInTheDocument()
    expect(within(box).getByRole('button', { name: 'Compter de nouveau' })).toBeInTheDocument()
  })
})

describe('the same under the add box', () => {
  const type = async (name: string) => {
    const field = await screen.findByLabelText('Add an item')
    fireEvent.change(field, { target: { value: name } })
    return field
  }

  it('opens the foods, sets one apart, and closes for another name', async () => {
    const fake = setup()
    fake.state.regulars = []
    renderApp(fake.services, '/list')
    const field = await type('Pain')
    const line = await screen.findByRole('button', { name: 'You have some: ½ bag (pantry) + 1 (freezer)' })
    expect(line.closest('[role="status"]')).not.toBeNull()
    fireEvent.click(line)
    fireEvent.click(screen.getByRole('button', { name: FESSE }))
    fireEvent.click(screen.getByRole('button', { name: 'Counts only as Pain fesse' }))
    // One food counted again: "None left" is about it.
    expect(screen.getByRole('button', { name: 'You have some: ½ bag, pantry' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'None left: Pain' })).toBeInTheDocument()
    await waitFor(() => expect(counted(fake)).toEqual(['Pain fesse']))
    fireEvent.change(field, { target: { value: 'Pain fesse' } })
    // The longer name: the line starts closed, and Pain fesse counts for it.
    const fesse = await screen.findByRole('button', { name: /^You have some: .*freezer/ })
    expect(fesse).toHaveAttribute('aria-expanded', 'false')
  })

  it('finishing from the list keeps what is typed, with Undo', async () => {
    const fake = setup()
    fake.state.regulars = []
    renderApp(fake.services, '/list')
    const field = await type('Pain')
    fireEvent.click(await screen.findByRole('button', { name: /^You have some/ }))
    fireEvent.click(screen.getByRole('button', { name: PAIN }))
    fireEvent.click(screen.getByRole('button', { name: 'Used it all' }))
    expect(await screen.findByText('Pain: used it all.')).toBeInTheDocument()
    await waitFor(() => expect(field).toHaveFocus())
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await screen.findByText('Pain is back.')).toBeInTheDocument()
  })

  it('says when the only food at home isn’t counted', async () => {
    const fake = setup({ items: [items[1]] })
    fake.state.regulars = []
    setApart(fake)
    renderApp(fake.services, '/list')
    await type('Pain')
    fireEvent.click(await screen.findByRole('button', { name: 'At home, not counted: Pain fesse' }))
    fireEvent.click(screen.getByRole('button', { name: 'Count it again' }))
    expect(screen.getByRole('button', { name: 'You have some: 1, freezer' })).toBeInTheDocument()
    await waitFor(() => expect(counted(fake)).toEqual([]))
  })
})

describe('ticking off what was bought', () => {
  const line = (id: string, name: string) => ({ id, name, quantity: null, recipeTitle: null, checked: false, createdAt: `2026-12-18T00:00:0${id}Z` })

  it('a food counted only under its own name doesn’t tick a shorter line', async () => {
    const fake = setup({ items: [] })
    setApart(fake)
    fake.state.shoppingItems = [line('1', 'Pain'), line('2', 'Pain fesse')]
    fake.state.aiChanges = [proposedChange({ action: 'add', name: 'Pain fesse', location: null })]
    renderApp(fake.services)
    fireEvent.change(await screen.findByRole('textbox', { name: 'Tell the app what you ate, threw out or bought' }), { target: { value: 'I bought pain fesse' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm 1 change' }))
    await waitFor(() => expect(fake.state.shoppingItems.map((l) => l.checked)).toEqual([false, true]))
  })
})

describe('slow answers and two phones (review of 2026-12-23)', () => {
  const gate = () => {
    let open!: () => void
    const closed = new Promise<void>((r) => (open = r))
    return { closed, open }
  }
  const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 20))))

  it('a load that never answers doesn’t hold up what was bought', async () => {
    const fake = setup({ items: [] })
    fake.state.regulars = []
    fake.services.shopping.exactFoods = () => new Promise(() => {})
    fake.state.shoppingItems = [{ id: '1', name: 'Milk', quantity: null, recipeTitle: null, checked: false, createdAt: '2026-12-18T00:00:01Z' }]
    fake.state.aiChanges = [proposedChange({ action: 'add', name: 'Milk', location: null })]
    renderApp(fake.services)
    fireEvent.change(await screen.findByRole('textbox', { name: 'Tell the app what you ate, threw out or bought' }), { target: { value: 'I bought milk' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm 1 change' }))
    await waitFor(() => expect(fake.state.shoppingItems[0].checked).toBe(true), { timeout: 4500 })
  }, 10_000)

  it('two quick taps while the names load: the screen ends as saved', async () => {
    const fake = setup()
    const { exactFoods, addExactFood, removeExactFood } = fake.services.shopping
    const [load, add, remove] = [gate(), gate(), gate()]
    let loads = 0
    fake.services.shopping.exactFoods = async (h) => {
      const list = await exactFoods(h)
      if (++loads === 1) await load.closed
      return list
    }
    fake.services.shopping.addExactFood = async (h, name) => (await add.closed, addExactFood(h, name))
    fake.services.shopping.removeExactFood = async (id) => (await remove.closed, removeExactFood(id))
    renderApp(fake.services, '/list')
    const box = await regularsCard()
    await openLine(box)
    await openFood(box, FESSE)
    fireEvent.click(within(box).getByRole('button', { name: 'Counts only as Pain fesse' }))
    await settle()
    load.open()
    await settle()
    fireEvent.click(within(box).getByRole('button', { name: 'Count it again' }))
    add.open()
    await settle()
    remove.open()
    await settle()
    expect(counted(fake)).toEqual([])
    expect(within(box).queryByText('Not counted')).not.toBeInTheDocument()
  })

  it('an amount changed on the other phone is shown, not written over', async () => {
    const fake = setup()
    renderApp(fake.services, '/list')
    const box = await regularsCard()
    await openLine(box)
    const { actions } = await openFood(box, PAIN)
    const pain = () => fake.state.items.find((i) => i.id === 'pain')!
    act(() => fake.remoteChange({ type: 'upsert', item: { ...pain(), quantity: 675, unit: 'g' } }))
    const field = within(actions).getByLabelText('Amount (g)')
    fireEvent.change(field, { target: { value: '1' } })
    fireEvent.click(within(actions).getByRole('button', { name: 'Save' }))
    expect(await within(actions).findByRole('alert')).toHaveTextContent('This food was changed on another phone. Nothing was saved: check the amount.')
    expect(field).toHaveValue('675')
    expect(pain()).toMatchObject({ quantity: 675, unit: 'g' })
    // Looked at: the next save is theirs.
    fireEvent.change(field, { target: { value: '300' } })
    fireEvent.click(within(actions).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(pain()).toMatchObject({ quantity: 300, unit: 'g' }))
  })

  it('0 left is finished, with Undo', async () => {
    const fake = setup()
    renderApp(fake.services, '/list')
    const box = await regularsCard()
    await openLine(box)
    const { actions } = await openFood(box, FESSE)
    fireEvent.change(within(actions).getByRole('textbox'), { target: { value: '0' } })
    fireEvent.click(within(actions).getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('button', { name: 'Undo' })).toBeInTheDocument()
    expect(fake.state.items.find((i) => i.id === 'fesse')).not.toMatchObject({ quantity: 0 })
  })

  it('a failed save doesn’t show under another name typed since; two places don’t share a field', async () => {
    const fake = setup()
    const add = gate()
    fake.services.shopping.addExactFood = async () => {
      await add.closed
      throw new ServiceError('network')
    }
    renderApp(fake.services, '/list')
    const box = await regularsCard()
    await openLine(box)
    await openFood(box, FESSE)
    const field = screen.getByLabelText('Add an item')
    fireEvent.change(field, { target: { value: 'Pain' } })
    fireEvent.click(await screen.findByRole('button', { name: /^You have some/ }))
    fireEvent.click(screen.getAllByRole('button', { name: FESSE }).find((b) => !box.contains(b))!)
    const amounts = screen.getAllByLabelText('Amount')
    expect(new Set(amounts.map((a) => a.id)).size).toBe(amounts.length)
    fireEvent.click(screen.getAllByRole('button', { name: 'Counts only as Pain fesse' }).find((b) => !box.contains(b))!)
    fireEvent.change(field, { target: { value: 'Milk' } })
    field.focus()
    await waitFor(() => expect(screen.queryByRole('button', { name: /^You have some/ })).not.toBeInTheDocument())
    add.open()
    await settle()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(field).toHaveFocus()
  })
})
