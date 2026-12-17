import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { mergeDetected, photoOperations, textOperations, type ReviewChange, type ReviewItem } from './lib/proposals'
import { batches } from './lib/photos'
import { ServiceError } from './services/types'
import { createFakeServices, fakeItem, proposedChange, proposedItem } from './test/fakeServices'
import { renderApp } from './test/render'

// jsdom has no canvas: photo preparation is replaced by a stand-in that keeps the place.
vi.mock('./lib/photos', async (orig) => ({
  ...(await orig<typeof import('./lib/photos')>()),
  preparePhoto: async (_file: Blob, location: string) => ({ jpegBase64: 'AAAA', location }),
}))

beforeEach(async () => {
  localStorage.clear()
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true })
  await act(() => i18n.changeLanguage('en'))
  URL.createObjectURL = vi.fn(() => 'blob:photo')
  URL.revokeObjectURL = vi.fn()
})

const photo = () => new File(['x'], 'p.jpg', { type: 'image/jpeg' })
const review = (p: Partial<ReviewItem>): ReviewItem => ({ ...proposedItem(p), key: 'k', include: true, answered: false, ...p })
const rchange = (p: Partial<ReviewChange>): ReviewChange => ({ ...proposedChange(p), key: 'k', include: true, ...p })

describe('proposal logic', () => {
  it('splits photos into requests of 4', () => {
    expect(batches([1, 2, 3, 4, 5, 6, 7, 8, 9], 4)).toEqual([[1, 2, 3, 4], [5, 6, 7, 8], [9]])
  })

  it('merges batches: same food in the same place once, keeping the surer one', () => {
    const merged = mergeDetected([
      [proposedItem({ canonicalName: 'milk', question: 'Milk?' })],
      [proposedItem({ canonicalName: 'Milk' }), proposedItem({ canonicalName: 'milk', location: 'freezer' })],
    ])
    expect(merged.map((m) => [m.location, m.question])).toEqual([
      ['fridge', null],
      ['freezer', null],
    ])
  })

  it('photo items: a match updates the existing item, others are added, unticked ones are left out', () => {
    const ops = photoOperations([
      review({ name: 'Milk', matchId: 'm1', quantity: 1, unit: 'L' }),
      review({ name: 'Eggs', canonicalName: 'egg', quantity: 12, unit: 'pcs', category: 'eggs' }),
      review({ name: 'Plate', include: false }),
    ])
    expect(ops).toEqual([
      { kind: 'update', id: 'm1', patch: { quantity: 1, unit: 'L', location: 'fridge' } },
      { kind: 'add', item: { name: 'Eggs', canonicalName: 'egg', category: 'eggs', quantity: 12, unit: 'pcs', location: 'fridge', expiresOn: null } },
    ])
  })

  it('typed changes: adding to an existing item sums the same unit; remove, move and update use the item', () => {
    const inventory = [fakeItem({ id: 'milk', name: 'Milk', quantity: 1, unit: 'L' }), fakeItem({ id: 'peas', name: 'Peas' })]
    const ops = textOperations(
      [
        rchange({ action: 'add', itemId: 'milk', quantity: 2, unit: 'l' }),
        rchange({ action: 'move', itemId: 'peas', location: 'freezer' }),
        rchange({ action: 'remove', itemId: 'milk' }),
        rchange({ action: 'update', itemId: 'milk', quantity: 0.5 }),
        rchange({ action: 'add', name: 'Bread', canonicalName: 'bread', category: 'bakery', location: 'pantry' }),
        rchange({ action: 'remove', unmatched: true, include: false }),
      ],
      inventory,
    )
    expect(ops).toEqual([
      { kind: 'update', id: 'milk', patch: { quantity: 3, unit: 'L' } },
      { kind: 'update', id: 'peas', patch: { location: 'freezer' } },
      { kind: 'remove', id: 'milk' },
      { kind: 'update', id: 'milk', patch: { quantity: 0.5 } },
      { kind: 'add', item: { name: 'Bread', canonicalName: 'bread', category: 'bakery', quantity: null, unit: null, location: 'pantry', expiresOn: null } },
    ])
  })
})

describe('scan: photo, analysis, review', () => {
  it('the empty inventory points to Scan and Add by text', async () => {
    renderApp(createFakeServices({ signedIn: true, household: true }).services, '/inventory')
    expect(await screen.findByRole('link', { name: 'Scan a photo' })).toHaveAttribute('href', '/scan')
    expect(screen.getByRole('link', { name: 'Add by text' })).toHaveAttribute('href', '/inventory/update')
  })

  it('sends photos tagged with their place, asks about unsure items, and saves only after confirming', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 'm1', name: 'Milk 2%', quantity: 0.5, unit: 'L' }] })
    fake.state.aiItems = [
      [
        proposedItem({ name: 'Milk 2%', canonicalName: 'milk', category: 'dairy', quantity: 2, unit: 'L', matchId: 'm1' }),
        proposedItem({ name: 'Container', canonicalName: 'leftovers', confidence: 0.4, question: 'What is in the blue container?', choices: ['Soup', 'Chili'], couldFreeze: true }),
        proposedItem({ name: 'Peas', canonicalName: 'pea', location: 'freezer', category: 'frozen', photo: 1 }),
      ],
    ]
    renderApp(fake.services, '/scan')
    fireEvent.change(await screen.findByTestId('camera-input'), { target: { files: [photo()] } })
    fireEvent.click(screen.getByRole('radio', { name: 'Freezer' }))
    fireEvent.change(screen.getByTestId('gallery-input'), { target: { files: [photo()] } })
    expect(within(screen.getByRole('list', { name: 'Photos to analyze' })).getAllByRole('img').map((i) => i.getAttribute('alt'))).toEqual([
      'Photo 1, Fridge',
      'Photo 2, Freezer',
    ])
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 2 photos' }))

    expect(await screen.findByRole('heading', { name: 'Detected items' })).toBeInTheDocument()
    expect(fake.state.aiPhotoCalls).toEqual([[{ jpegBase64: 'AAAA', location: 'fridge' }, { jpegBase64: 'AAAA', location: 'freezer' }]])
    expect(screen.getByText('Already in inventory: Milk 2% (0.5 L). Saving updates it.')).toBeInTheDocument()

    const confirm = screen.getByRole('button', { name: 'Confirm 3 items' })
    expect(confirm).toBeDisabled()
    expect(screen.getByText('Answer 1 question first.')).toBeInTheDocument()

    const question = screen.getByRole('group', { name: 'What is in the blue container?' })
    fireEvent.click(within(question).getByRole('button', { name: 'Chili' }))
    fireEvent.click(screen.getByRole('button', { name: 'Put it in the freezer instead' }))
    expect(confirm).toBeEnabled()
    fireEvent.click(confirm)

    await screen.findByRole('list', { name: 'Items' })
    expect(fake.state.items.map((i) => [i.name, i.canonicalName, i.location, i.quantity])).toEqual([
      ['Milk 2%', null, 'fridge', 2],
      // The answer replaces the AI's simple name, so later changes match "chili".
      ['Chili', 'chili', 'freezer', null],
      ['Peas', 'pea', 'freezer', null],
    ])
  })

  it('an item can be edited or left out before saving', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.aiItems = [[proposedItem({ name: 'Yogourt', canonicalName: 'yogurt' }), proposedItem({ name: 'Plate', canonicalName: 'plate' })]]
    renderApp(fake.services, '/scan')
    fireEvent.change(await screen.findByTestId('camera-input'), { target: { files: [photo()] } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 1 photo' }))
    await screen.findByRole('heading', { name: 'Detected items' })

    fireEvent.click(screen.getByRole('checkbox', { name: 'Plate' }))
    fireEvent.click(screen.getByRole('button', { name: 'Edit Yogourt' }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Greek yogurt' } })
    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '0,75' } })
    fireEvent.change(screen.getByLabelText('Unit'), { target: { value: 'kg' } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 1 item' }))

    await screen.findByRole('list', { name: 'Items' })
    expect(fake.state.items).toMatchObject([{ name: 'Greek yogurt', quantity: 0.75, unit: 'kg' }])
  })

  it('sends at most 4 photos per request', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    renderApp(fake.services, '/scan')
    fireEvent.change(await screen.findByTestId('gallery-input'), { target: { files: Array.from({ length: 6 }, photo) } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 6 photos' }))
    await screen.findByText(/No food was found/)
    expect(fake.state.aiPhotoCalls.map((c) => c.length)).toEqual([4, 2])
  })

  it('explains AI limits and offers manual entry', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.aiError = new ServiceError('household_limit')
    renderApp(fake.services, '/scan')
    fireEvent.change(await screen.findByTestId('camera-input'), { target: { files: [photo()] } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 1 photo' }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent("Your household has used today's AI requests.")
    expect(within(alert).getByRole('link', { name: 'Add an item by hand instead' })).toHaveAttribute('href', '/inventory/new')
  })

  it('tells users photos are not kept, in French too', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    renderApp(createFakeServices({ signedIn: true, household: true }).services, '/scan')
    expect(await screen.findByText(/elles ne sont jamais enregistrées/)).toBeInTheDocument()
  })
})

describe('typed updates', () => {
  it('asks which chicken, then applies only after confirming', async () => {
    const fake = createFakeServices({
      signedIn: true,
      household: true,
      items: [
        { id: 'c1', name: 'Whole chicken', location: 'freezer' },
        { id: 'c2', name: 'Chicken thighs', location: 'fridge' },
      ],
    })
    fake.state.aiChanges = [proposedChange({ action: 'remove', name: 'chicken', candidateIds: ['c1', 'c2'], question: 'Which chicken do you mean?' })]
    renderApp(fake.services, '/inventory')
    fireEvent.click(await screen.findByRole('link', { name: /Type a change/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'We finished the chicken' }))
    fireEvent.click(screen.getByRole('button', { name: 'Read my change' }))

    expect(await screen.findByText('Which chicken do you mean?')).toBeInTheDocument()
    expect(fake.state.aiTextCalls).toEqual(['We finished the chicken'])
    const confirm = screen.getByRole('button', { name: 'Confirm 1 change' })
    expect(confirm).toBeDisabled()
    fireEvent.click(screen.getByRole('radio', { name: /Chicken thighs · Fridge/ }))
    expect(screen.getByText('Remove Chicken thighs (finished)')).toBeInTheDocument()
    fireEvent.click(confirm)

    await screen.findByRole('list', { name: 'Items' })
    expect(fake.state.items.map((i) => i.id)).toEqual(['c1'])
  })

  it('shows a change it cannot match and leaves it out', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.aiChanges = [
      proposedChange({ action: 'remove', name: 'caviar', unmatched: true, question: '“caviar” is not in the inventory. Check the name.' }),
      proposedChange({ action: 'add', name: 'Milk', quantity: 2, unit: 'L', location: 'fridge', category: 'dairy' }),
    ]
    renderApp(fake.services, '/inventory/update')
    fireEvent.change(await screen.findByLabelText('What changed? (English or French)'), { target: { value: 'no more caviar, add 2 L milk' } })
    fireEvent.click(screen.getByRole('button', { name: 'Read my change' }))
    expect(await screen.findByText('“caviar” is not in the inventory. Check the name.')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Remove caviar (finished)' })).toBeDisabled()
    expect(screen.getByText('Add Milk 2 L → Fridge')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 1 change' }))
    await screen.findByRole('list', { name: 'Items' })
    expect(fake.state.items).toMatchObject([{ name: 'Milk', quantity: 2, unit: 'L', location: 'fridge' }])
  })

  it('is unavailable offline', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })
    renderApp(createFakeServices({ signedIn: true, household: true }).services, '/inventory/update')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Read my change' })).toBeDisabled())
  })
})
