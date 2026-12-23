import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { clearMemory } from './lib/memory'
import { ServiceError, type Member, type WrittenLine } from './services/types'
import { createFakeServices } from './test/fakeServices'
import { renderApp } from './test/render'

// jsdom has no canvas: the photo preparation is replaced by a stand-in.
vi.mock('./lib/photos', async (orig) => ({
  ...(await orig<typeof import('./lib/photos')>()),
  prepareImage: async () => 'PHOTO',
}))

let onLine = true
beforeEach(async () => {
  localStorage.clear()
  clearMemory()
  onLine = true
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => onLine })
  await act(() => i18n.changeLanguage('en'))
})

const photo = () => new File(['x'], 'list.jpg', { type: 'image/jpeg' })
const line = (name: string, o: Partial<WrittenLine> = {}): WrittenLine => ({ name, quantity: null, crossedOut: false, unsure: false, ...o })
const onList = (id: string, name: string, quantity: string | null = null, checked = false) => ({ id, name, quantity, recipeTitle: null, checked, createdAt: `2026-12-18T00:00:0${id}Z` })

function listFake() {
  const fake = createFakeServices({ signedIn: true, household: true })
  fake.state.aiListLines = [line('Oat milk', { quantity: '2 L' }), line('Leaks', { quantity: '3', unsure: true }), line('Coffee', { crossedOut: true }), line('Butter')]
  return fake
}
const scan = async (photos = 1) => fireEvent.change(await screen.findByTestId('list-gallery'), { target: { files: Array.from({ length: photos }, photo) } })
const names = (fake: ReturnType<typeof listFake>) => fake.state.shoppingItems.map((i) => [i.name, i.quantity])

describe('Scan a written list', () => {
  it('from an empty list: reads the photo, and adds the checked lines, corrected', async () => {
    const fake = listFake()
    renderApp(fake.services, '/list')
    fireEvent.click(await screen.findByRole('link', { name: 'Scan a written list' }))
    await scan()

    expect(await screen.findByRole('heading', { name: 'Check the list' })).toBeInTheDocument()
    expect(fake.state.aiListCalls).toEqual([['PHOTO']])
    // Nothing is added before the person says so.
    expect(names(fake)).toEqual([])
    expect(screen.getByRole('checkbox', { name: 'Add Coffee' })).not.toBeChecked()
    expect(screen.getByText('Crossed out on paper')).toBeInTheDocument()

    const leeks = screen.getByRole('textbox', { name: 'Item 2' })
    expect(leeks).toHaveAccessibleDescription('Hard to read: check this one')
    fireEvent.change(leeks, { target: { value: 'Leeks' } })
    expect(screen.queryByText('Hard to read: check this one')).not.toBeInTheDocument()
    fireEvent.change(screen.getByRole('textbox', { name: 'Amount for item 1' }), { target: { value: '' } })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Add Butter' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add 2 items' }))

    expect(await screen.findByRole('heading', { name: 'Shopping List' })).toBeInTheDocument()
    expect(names(fake)).toEqual([['Oat milk', null], ['Leeks', '3']])
  })

  it('leaves out what is on the list already, unless it is ticked; what is in the cart counts as gone', async () => {
    const fake = listFake()
    fake.state.shoppingItems = [onList('1', 'butter'), onList('2', 'Oat milk', '2 L', true)]
    renderApp(fake.services, '/list/scan')
    await scan()
    const butter = await screen.findByRole('checkbox', { name: 'Add Butter' })
    await waitFor(() => expect(butter).not.toBeChecked())
    expect(within(butter.closest('li')!).getByText('Already on the list')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Add Oat milk' })).toBeChecked()
    fireEvent.click(butter)
    expect(screen.getByRole('button', { name: 'Add 3 items' })).toBeEnabled()
  })

  it('an emptied line is not added', async () => {
    const fake = listFake()
    fake.state.aiListLines = [line('Eggs')]
    renderApp(fake.services, '/list/scan')
    await scan()
    fireEvent.change(await screen.findByRole('textbox', { name: 'Item 1' }), { target: { value: '  ' } })
    expect(screen.getByRole('button', { name: 'Add 0 items' })).toBeDisabled()
  })

  it('reads four photos at most, and says so', async () => {
    const fake = listFake()
    renderApp(fake.services, '/list/scan')
    await scan(5)
    expect(await screen.findByText('Only the first 4 photos were read.')).toBeInTheDocument()
    expect(fake.state.aiListCalls[0]).toHaveLength(4)
  })

  it('no list on the photo: says so, and offers another', async () => {
    const fake = listFake()
    fake.state.aiListLines = []
    renderApp(fake.services, '/list/scan')
    await scan()
    expect(await screen.findByText(/^No list could be read/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Add/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Start over with another photo' }))
    expect(await screen.findByRole('button', { name: 'Take a photo' })).toBeEnabled()
  })

  it('left while reading or checking: found again as it was, without another reading', async () => {
    const fake = listFake()
    const first = renderApp(fake.services, '/list/scan')
    await scan()
    first.unmount()
    await act(() => new Promise((r) => setTimeout(r, 20)))
    const second = renderApp(fake.services, '/list/scan')
    fireEvent.change(await screen.findByRole('textbox', { name: 'Item 2' }), { target: { value: 'Leeks' } })
    second.unmount()
    renderApp(fake.services, '/list/scan')
    expect(await screen.findByRole('textbox', { name: 'Item 2' })).toHaveValue('Leeks')
    expect(fake.state.aiListCalls).toHaveLength(1)
  })

  it('a failed reading or a full list says why, and loses nothing', async () => {
    const fake = listFake()
    fake.state.aiError = new ServiceError('household_limit')
    renderApp(fake.services, '/list/scan')
    await scan()
    expect(await screen.findByRole('alert')).toHaveTextContent('used today')

    fake.state.aiError = null
    await scan()
    const add = vi.spyOn(fake.services.shopping, 'add').mockRejectedValue(new ServiceError('list_full'))
    fireEvent.click(await screen.findByRole('button', { name: 'Add 3 items' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('300 items')
    expect(screen.getByRole('textbox', { name: 'Item 1' })).toHaveValue('Oat milk')
    add.mockRestore()
    fireEvent.click(screen.getByRole('button', { name: 'Add 3 items' }))
    expect(await screen.findByRole('heading', { name: 'Shopping List' })).toBeInTheDocument()
    expect(names(fake)).toHaveLength(3)
  })

  it('left while it is being added: not offered again, and nobody is pulled back to the list', async () => {
    const fake = listFake()
    let finish = () => {}
    const real = fake.services.shopping.add
    vi.spyOn(fake.services.shopping, 'add').mockImplementation(async (...a) => {
      await new Promise<void>((r) => (finish = r))
      return real(...a)
    })
    renderApp(fake.services, '/list/scan')
    await scan()
    fireEvent.click(await screen.findByRole('button', { name: 'Add 3 items' }))
    fireEvent.click(screen.getByRole('link', { name: 'List' }))
    fireEvent.click(await screen.findByRole('link', { name: 'Scan a written list' }))
    expect(await screen.findByRole('button', { name: 'Take a photo' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: 'Recipes' }))
    await act(async () => finish())
    await waitFor(() => expect(names(fake)).toHaveLength(3))
    await act(() => new Promise((r) => setTimeout(r, 20)))
    expect(screen.queryByRole('heading', { name: 'Shopping List' })).not.toBeInTheDocument()
  })

  it('left, then adding fails: the lines come back with the reason', async () => {
    const fake = listFake()
    let fail = () => {}
    vi.spyOn(fake.services.shopping, 'add').mockImplementation(() => new Promise((_, no) => (fail = () => no(new ServiceError('list_full')))))
    renderApp(fake.services, '/list/scan')
    await scan()
    fireEvent.click(await screen.findByRole('button', { name: 'Add 3 items' }))
    fireEvent.click(screen.getByRole('link', { name: 'List' }))
    await screen.findByRole('heading', { name: 'Shopping List' })
    await act(async () => fail())
    fireEvent.click(await screen.findByRole('link', { name: 'Scan a written list' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('300 items')
    expect(screen.getByRole('textbox', { name: 'Item 1' })).toHaveValue('Oat milk')
  })

  it('bought on the other phone while the lines are checked: it doesn’t tick itself', async () => {
    const fake = listFake()
    fake.state.shoppingItems = [onList('1', 'Butter')]
    renderApp(fake.services, '/list/scan')
    await scan()
    await screen.findByText('Already on the list')
    act(() => fake.remoteShoppingChange({ type: 'upsert', item: onList('1', 'Butter', null, true) }))
    await waitFor(() => expect(screen.queryByText('Already on the list')).not.toBeInTheDocument())
    expect(screen.getByRole('checkbox', { name: 'Add Butter' })).not.toBeChecked()
    // Changed to something else, it is a new line.
    fireEvent.change(screen.getByRole('textbox', { name: 'Item 4' }), { target: { value: 'Peanut butter' } })
    expect(screen.getByRole('checkbox', { name: 'Add Peanut butter' })).toBeChecked()
  })

  it('the list never loaded: says so, and adds nothing that may be there already', async () => {
    const fake = listFake()
    vi.spyOn(fake.services.shopping, 'list').mockRejectedValue(new ServiceError('unknown'))
    renderApp(fake.services, '/list/scan')
    await scan()
    expect(await screen.findByRole('button', { name: /^Add \d/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('needs a connection', async () => {
    onLine = false
    renderApp(listFake().services, '/list/scan')
    expect(await screen.findByRole('button', { name: 'Take a photo' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Choose photos' })).toBeDisabled()
  })

  it('a “recipes and list” member, who can’t use photos, is not offered it', async () => {
    const alex: Member = { userId: 'u2', displayName: 'Alex', role: 'owner' }
    const fake = createFakeServices({ signedIn: true, household: true, myRole: 'recipes', otherMembers: [alex] })
    fake.state.shoppingItems = [onList('1', 'Butter')]
    renderApp(fake.services, '/list')
    expect(await screen.findByRole('checkbox', { name: /^Butter/ })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Scan a written list' })).not.toBeInTheDocument()
  })

  it('in French', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    const fake = listFake()
    fake.state.aiListLines = [line('Poireaux')]
    renderApp(fake.services, '/list')
    fireEvent.click(await screen.findByRole('link', { name: 'Numériser une liste écrite' }))
    await scan()
    expect(await screen.findByRole('heading', { name: 'Vérifier la liste' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ajouter 1 article' })).toBeEnabled()
  })
})
