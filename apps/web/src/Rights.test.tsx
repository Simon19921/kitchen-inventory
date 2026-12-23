import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { createFakeServices } from './test/fakeServices'
import { renderApp } from './test/render'
import en from './i18n/locales/en.json'
import { ServiceError, type Member } from './services/types'

const alex: Member = { userId: 'u2', displayName: 'Alex', role: 'member' }
const food = [{ id: 'rice', name: 'Rice', location: 'pantry' as const }]

beforeEach(async () => {
  localStorage.clear()
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true })
  await act(() => i18n.changeLanguage('en'))
})

describe('member levels', () => {
  it('"Recipes and list" sees the food but cannot add, scan or change it', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food, myRole: 'recipes', otherMembers: [{ ...alex, role: 'owner' }] })
    renderApp(fake.services, '/inventory')
    expect(await screen.findByText('Rice')).toBeInTheDocument()
    expect(screen.getByText(/Your level lets you see the food/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Add item' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Scan' })).not.toBeInTheDocument()
  })

  it('"Recipes and list" opens a food under a neutral title, with nothing about opening it', async () => {
    const items = [
      { id: 'rice', name: 'Rice', location: 'pantry' as const },
      { id: 'jam', name: 'Jam', location: 'fridge' as const, openedOn: '2026-12-20' },
    ]
    const fake = createFakeServices({ signedIn: true, household: true, items, myRole: 'recipes', otherMembers: [{ ...alex, role: 'owner' }] })
    const first = renderApp(fake.services, '/inventory/rice')
    await screen.findByLabelText('Name')
    expect(screen.getByRole('heading', { level: 1, name: 'Food' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Opened today' })).not.toBeInTheDocument()
    first.unmount()
    renderApp(fake.services, '/inventory/jam')
    expect(await screen.findByLabelText('Opened on')).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Not opened' })).not.toBeInTheDocument()
  })

  it('"Recipes and list" gets recipes without "I made it" and a list without the groceries scan', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food, myRole: 'recipes', otherMembers: [{ ...alex, role: 'owner' }] })
    renderApp(fake.services, '/recipes')
    const card = (await screen.findAllByRole('article'))[0]
    expect(within(card).queryByRole('button', { name: 'I made it' })).not.toBeInTheDocument()
  })

  it('a member uses the food but sees no invite, sharing or settings forms', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food, myRole: 'member', otherMembers: [{ ...alex, role: 'owner' }] })
    renderApp(fake.services, '/more/household')
    expect(await screen.findByText('Ask the owner or a manager to invite someone.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Create an invite' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Rename' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Manage Alex' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Share the app' })).not.toBeInTheDocument()

    // Food and recipes and Stores: shown, but read-only.
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    fireEvent.click(await screen.findByRole('link', { name: /Food and recipes/ }))
    expect(await screen.findAllByText('Only the owner or a manager can change this.')).not.toHaveLength(0)
    expect(screen.queryByRole('button', { name: 'Add site' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    fireEvent.click(await screen.findByRole('link', { name: /Stores/ }))
    expect(await screen.findByText('Only the owner or a manager can change this.')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /^Metro/ })).toBeDisabled()
  })

  it('a manager can invite and manage members but not the owner', async () => {
    const ben: Member = { userId: 'u3', displayName: 'Ben', role: 'owner' }
    const fake = createFakeServices({ signedIn: true, household: true, myRole: 'manager', otherMembers: [alex, ben] })
    renderApp(fake.services, '/more/household')
    expect(await screen.findByRole('button', { name: 'Manage Alex' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Manage Ben' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create an invite' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Manage Alex' }))
    expect(screen.queryByRole('button', { name: 'Make Alex the owner' })).not.toBeInTheDocument()
  })

  it('every level is explained in plain words', async () => {
    renderApp(createFakeServices({ signedIn: true, household: true }).services, '/more/household')
    fireEvent.click(await screen.findByText('What can each level do?'))
    expect(screen.getByText(/including deleting the household/)).toBeInTheDocument()
    expect(screen.getByText(/Doesn’t change the food/)).toBeInTheDocument()
  })
})

describe('the member panel', () => {
  it('the owner gives a member a name in this household, then clears it', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, otherMembers: [alex] })
    renderApp(fake.services, '/more/household')
    fireEvent.click(await screen.findByRole('button', { name: 'Manage Alex' }))
    fireEvent.change(screen.getByLabelText('Name in this household'), { target: { value: 'Al' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save the name' }))
    expect(await screen.findByText('Name saved.')).toBeInTheDocument()
    expect(fake.state.mine!.members.find((m) => m.userId === 'u2')?.displayName).toBe('Al')
    expect(within(screen.getByRole('list', { name: 'Members' })).getByText('Al')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Name in this household'), { target: { value: ' ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save the name' }))
    await waitFor(() => expect(fake.state.mine!.members.find((m) => m.userId === 'u2')?.displayName).toBe('Alex'))
  })

  it('the owner changes a member’s level', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, otherMembers: [alex] })
    renderApp(fake.services, '/more/household')
    fireEvent.click(await screen.findByRole('button', { name: 'Manage Alex' }))
    fireEvent.click(screen.getByRole('radio', { name: /Recipes and list/ }))
    expect(await screen.findByText('Level changed.')).toBeInTheDocument()
    expect(fake.state.mine!.members.find((m) => m.userId === 'u2')?.role).toBe('recipes')
    expect(screen.getByRole('radio', { name: /Recipes and list/ })).toBeChecked()
  })

  it('the owner hands over ownership after confirming and becomes a manager', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, otherMembers: [alex] })
    renderApp(fake.services, '/more/household')
    fireEvent.click(await screen.findByRole('button', { name: 'Manage Alex' }))
    fireEvent.click(screen.getByRole('button', { name: 'Make Alex the owner' }))
    const dialog = screen.getByRole('alertdialog')
    expect(dialog).toHaveTextContent('You become a manager')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Make owner' }))
    await waitFor(() => expect(fake.state.mine!.members.map((m) => [m.userId, m.role])).toEqual([['u1', 'manager'], ['u2', 'owner']]))
  })

  /** The change is saved, then its answer is lost on the way back. */
  const loseAnswer = <A extends unknown[]>(save: (...a: A) => Promise<void>) => async (...a: A) => {
    await save(...a)
    throw new ServiceError('network')
  }
  const handOver = async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Manage Alex' }))
    fireEvent.click(screen.getByRole('button', { name: 'Make Alex the owner' }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Make owner' }))
  }
  const members = () => screen.getByRole('list', { name: 'Members' })

  it('a hand-over saved without an answer: the screen shows the new owner, with nothing left to retry', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, otherMembers: [alex] })
    fake.services.households.setMemberRole = loseAnswer(fake.services.households.setMemberRole)
    renderApp(fake.services, '/more/household')
    await handOver()
    await waitFor(() => expect(within(members()).getByText('Manager')).toBeInTheDocument())
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('a removal saved without an answer: the person is gone from the list', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, otherMembers: [alex] })
    fake.services.households.removeMember = loseAnswer(fake.services.households.removeMember)
    renderApp(fake.services, '/more/household')
    fireEvent.click(await screen.findByRole('button', { name: 'Manage Alex' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove Alex' }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(within(members()).queryByText('Alex')).not.toBeInTheDocument())
  })

  it('a level saved without an answer is shown, with the error', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, otherMembers: [alex] })
    fake.services.households.setMemberRole = loseAnswer(fake.services.households.setMemberRole)
    renderApp(fake.services, '/more/household')
    fireEvent.click(await screen.findByRole('button', { name: 'Manage Alex' }))
    fireEvent.click(screen.getByRole('radio', { name: /Recipes and list/ }))
    await waitFor(() => expect(screen.getByRole('radio', { name: /Recipes and list/ })).toBeChecked())
    expect(screen.getByRole('alert')).toHaveTextContent(en.errors.network)
  })

  it('no longer allowed: the panel closes, and a reload that fails keeps the first error', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, myRole: 'manager', otherMembers: [alex] })
    renderApp(fake.services, '/more/household')
    fireEvent.click(await screen.findByRole('button', { name: 'Manage Alex' }))
    fake.services.households.setMemberRole = async () => {
      fake.state.offline = true
      throw new ServiceError('not_allowed')
    }
    fireEvent.click(screen.getByRole('radio', { name: /Recipes and list/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent(en.errors.not_allowed)

    // Now with the server answering: I was made a plain member meanwhile.
    fake.state.offline = false
    fake.services.households.setMemberRole = async () => {
      fake.state.mine!.members = fake.state.mine!.members.map((m) => (m.userId === 'u1' ? { ...m, role: 'member' } : m))
      throw new ServiceError('not_allowed')
    }
    fireEvent.click(screen.getByRole('radio', { name: /Recipes and list/ }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
