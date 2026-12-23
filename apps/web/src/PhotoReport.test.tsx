import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { clearMemory } from './lib/memory'
import { addByHand, foundIn, listedIn } from './lib/photoReport'
import type { ReviewItem } from './lib/proposals'
import { ServiceError } from './services/types'
import { createFakeServices, fakeItem, proposedItem } from './test/fakeServices'
import { renderApp } from './test/render'

// jsdom has no canvas: a stand-in for the photo preparation.
vi.mock('./lib/photos', async (orig) => ({
  ...(await orig<typeof import('./lib/photos')>()),
  preparePhoto: async (_file: Blob, location: string) => ({ jpegBase64: 'AAAA', location }),
  REQUESTS_PER_MINUTE: 1000,
}))

let urls = 0
beforeEach(async () => {
  localStorage.clear()
  clearMemory()
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true })
  await act(() => i18n.changeLanguage('en'))
  URL.createObjectURL = vi.fn(() => `blob:${++urls}`)
  URL.revokeObjectURL = vi.fn()
})

const photo = () => new File(['x'], 'p.jpg', { type: 'image/jpeg' })
const eggs = proposedItem({ name: 'Eggs', canonicalName: 'egg' })
const butter = proposedItem({ name: 'Butter', canonicalName: 'butter' })
const jam = proposedItem({ name: 'Strawberry jam', canonicalName: 'strawberry jam' })

async function scan(answers: ReturnType<typeof createFakeServices>['state']['aiItems'], unnamed: number[] = []) {
  const fake = createFakeServices({ signedIn: true, household: true })
  fake.state.aiItems = answers
  fake.state.aiUnnamed = unnamed
  renderApp(fake.services, '/scan')
  fireEvent.change(await screen.findByTestId('gallery-input'), { target: { files: answers.map(photo) } })
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^Analyze ${answers.length} photo`) }))
  await screen.findByRole('heading', { name: 'Detected items' })
  return fake
}
const report = () => screen.getByText('What was found in each photo').closest('details')!
const inPhoto = (n: number) => within(within(report()).getByRole('heading', { name: new RegExp(`^Photo ${n}:`) }).closest('li')!)
const names = () => within(screen.getByRole('list', { name: 'Detected items' })).getAllByRole('checkbox').map((c) => document.getElementById(c.getAttribute('aria-labelledby')!)!.textContent)

describe('what was found in each photo', () => {
  it('is folded, with a count, and lists each photo with its food', async () => {
    await scan([[eggs, jam], [butter]], [2, 0])
    expect(report()).not.toHaveAttribute('open')
    expect(report()).toHaveTextContent('2 photos · 3 foods found · about 2 not recognized')
    expect(within(inPhoto(1).getByRole('list', { name: 'Found in photo 1' })).getAllByRole('listitem').map((l) => l.textContent)).toEqual(['Eggs,', 'Strawberry jam'])
    expect(inPhoto(1).getByText('2 foods found · about 2 not recognized')).toBeInTheDocument()
    expect(inPhoto(2).getByText('1 food found')).toBeInTheDocument()
    fireEvent.click(inPhoto(2).getByRole('button', { name: 'Enlarge photo 2' }))
    expect(screen.getByRole('dialog', { name: /^Photo 2:/ })).toBeInTheDocument()
  })

  it('looks again: sends what is listed, adds only what is new and keeps what was changed', async () => {
    const fake = await scan([[eggs], [butter]], [1, 0])
    fireEvent.click(screen.getByRole('checkbox', { name: 'Butter' }))
    // The AI gives the eggs again, and the butter it saw in the other photo.
    fake.state.aiItems = [[jam, eggs, butter]]
    fake.state.aiUnnamed = [0]
    fireEvent.click(inPhoto(1).getByRole('button', { name: 'Look again at photo 1' }))
    expect(screen.getByRole('button', { name: /^Confirm/ })).toBeDisabled()
    expect(await screen.findByText('1 more found, added below: Strawberry jam')).toBeInTheDocument()
    expect(fake.state.aiListed.at(-1)).toEqual(['Eggs'])
    expect(fake.state.aiPhotoCalls).toHaveLength(3)
    expect(names()).toEqual(['Eggs', 'Butter', 'Strawberry jam'])
    expect(screen.getByRole('checkbox', { name: 'Butter' })).not.toBeChecked()
    expect(screen.getByText('Second look, photo 1')).toBeInTheDocument()
    expect(report()).not.toHaveTextContent('not recognized')
    expect(screen.getByRole('button', { name: 'Confirm 2 items' })).toBeEnabled()
  })

  it('says when nothing more is found, and why a look failed', async () => {
    const fake = await scan([[eggs]])
    fake.state.aiItems = [[]]
    fireEvent.click(inPhoto(1).getByRole('button', { name: 'Look again at photo 1' }))
    expect(await screen.findByText('Nothing more was found.')).toBeInTheDocument()
    fake.state.aiItems = [new ServiceError('ai_busy')]
    fireEvent.click(inPhoto(1).getByRole('button', { name: 'Look again at photo 1' }))
    expect(await inPhoto(1).findByRole('alert')).toBeInTheDocument()
    expect(names()).toEqual(['Eggs'])
    expect(screen.getByRole('button', { name: 'Confirm 1 item' })).toBeEnabled()
  })

  it('reads a photo that was not read, which is then no longer unread', async () => {
    const fake = await scan([[eggs], new ServiceError('ai_busy')])
    expect(inPhoto(2).getByText('This photo was not read.')).toBeInTheDocument()
    fake.state.aiItems = [[butter]]
    fireEvent.click(inPhoto(2).getByRole('button', { name: 'Look again at photo 2' }))
    expect(await screen.findByRole('checkbox', { name: 'Butter' })).toBeChecked()
    expect(screen.queryByText(/could not be read/)).not.toBeInTheDocument()
    expect(inPhoto(2).getByText('1 food found')).toBeInTheDocument()
  })

  it('adds food typed by hand to the list and saves it', async () => {
    const fake = await scan([[eggs]])
    fireEvent.click(inPhoto(1).getByRole('button', { name: 'Add food you see in photo 1' }))
    fireEvent.change(inPhoto(1).getByLabelText('What else do you see?'), { target: { value: 'Mustard' } })
    fireEvent.click(inPhoto(1).getByRole('button', { name: 'Add' }))
    expect(screen.getByText('Mustard is added to the list below.')).toBeInTheDocument()
    expect(screen.getByText('Added by you, photo 1')).toBeInTheDocument()
    fireEvent.change(inPhoto(1).getByLabelText('What else do you see?'), { target: { value: 'eggs' } })
    fireEvent.click(inPhoto(1).getByRole('button', { name: 'Add' }))
    expect(screen.getByText('eggs is already in the list below.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 2 items' }))
    await waitFor(() => expect(fake.state.items.map((i) => i.name).sort()).toEqual(['Eggs', 'Mustard']))
  })

  it('stays open when nothing was found, and the food added starts the list', async () => {
    await scan([[]])
    expect(report()).toHaveAttribute('open')
    fireEvent.click(inPhoto(1).getByRole('button', { name: 'Add food you see in photo 1' }))
    fireEvent.change(inPhoto(1).getByLabelText('What else do you see?'), { target: { value: 'Mustard' } })
    fireEvent.click(inPhoto(1).getByRole('button', { name: 'Add' }))
    expect(names()).toEqual(['Mustard'])
    expect(report()).toHaveAttribute('open')
  })

  it('speaks French', async () => {
    await scan([[eggs]], [3])
    await act(() => i18n.changeLanguage('fr-CA'))
    expect(screen.getByText('Ce qui a été trouvé dans chaque photo').closest('details')).toHaveTextContent('1 photo · 1 aliment trouvé · environ 3 non reconnus')
  })
})

describe('the photo report, by the rules', () => {
  const row = (name: string, more: Partial<ReviewItem> = {}): ReviewItem => ({ ...proposedItem({ name }), key: name, readAs: name, include: true, answered: false, ...more })

  it('shows the names as they are now, and food seen in two photos under both', () => {
    const read = [proposedItem({ name: 'Eggs', photo: 0 }), proposedItem({ name: 'Cream', photo: 0 }), proposedItem({ name: 'Eggs', photo: 1 })]
    const rows = [row('Eggs', { include: false }), row('Sour cream', { readAs: 'Cream' })]
    expect(foundIn(0, read, rows)).toEqual([{ name: 'Eggs', ticked: false }, { name: 'Sour cream', ticked: true }])
    expect(foundIn(1, read, rows)).toEqual([{ name: 'Eggs', ticked: false }])
    expect(listedIn(0, read, rows)).toEqual(['Eggs', 'Cream', 'Sour cream'])
  })

  it('typed food updates the one in the inventory; groceries go where they are kept', () => {
    const mustard = fakeItem({ id: 'm1', name: 'Mustard', location: 'fridge' })
    expect(addByHand([], 'mustard', 0, 'fridge', [mustard], 'h').items[0]).toMatchObject({ matchId: 'm1', location: 'fridge', answered: true })
    expect(addByHand([], 'Rice', 0, 'groceries', [], 'h').items[0]).toMatchObject({ location: 'pantry', bought: true })
    const again = addByHand([row('Eggs', { include: false })], 'eggs', 0, 'fridge', [], 'h')
    expect(again).toMatchObject({ added: false, items: [{ include: true }] })
  })
})
