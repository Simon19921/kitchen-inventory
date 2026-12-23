import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { ServiceError } from './services/types'
import { createFakeServices, fakeItem, fakeRecipe } from './test/fakeServices'
import { renderApp } from './test/render'

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})

const chalet = { id: 'h3', name: 'Le chalet', dietaryPreference: null, language: 'fr-CA' as const }

/** Ann's home (h1, with milk) and the cottage (h3, with maple syrup). */
function twoHouseholds() {
  const fake = createFakeServices({ signedIn: true, household: true })
  fake.state.others = [{ household: chalet, members: [{ userId: 'u1', displayName: 'Me', role: 'member' }] }]
  fake.state.items = [fakeItem({ id: 'milk', name: 'Milk' }), fakeItem({ id: 'syrup', name: 'Maple syrup', householdId: 'h3' })]
  return fake
}

const switcher = () => screen.findByRole('list', { name: 'Your households' })

describe('one person in several households', () => {
  it('shows no switcher with one household, and offers to join or start another in More', async () => {
    renderApp(createFakeServices({ signedIn: true, household: true }).services, '/')
    await screen.findByRole('heading', { name: /Welcome/ })
    expect(screen.queryByRole('list', { name: 'Your households' })).not.toBeInTheDocument()
    cleanup()
    renderApp(createFakeServices({ signedIn: true, household: true }).services, '/more/household')
    expect(await screen.findByRole('heading', { name: 'Your households' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Join this household' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Start this household' })).toBeEnabled()
  })

  it('a member row wraps: a long name keeps its width, the level and Manage go under it', async () => {
    renderApp(createFakeServices({ signedIn: true, household: true, otherMembers: [{ userId: 'u2', displayName: 'Marie-Alexandrine', role: 'member' }] }).services, '/more/household')
    const name = await screen.findByText('Marie-Alexandrine')
    expect(name).toHaveClass('flex-[1_1_10rem]', 'break-words')
    expect(name).not.toHaveClass('wrap-anywhere')
    expect(name.parentElement).toHaveClass('flex-wrap')
    expect(name.nextElementSibling).toHaveClass('ml-auto')
  })

  it('switches households from Home: each has its own inventory, and AI requests go to the open one', async () => {
    const fake = twoHouseholds()
    renderApp(fake.services, '/inventory')
    expect(await screen.findByText('Milk')).toBeInTheDocument()
    expect(screen.queryByText('Maple syrup')).not.toBeInTheDocument()

    cleanup()
    renderApp(fake.services, '/')
    const list = await switcher()
    expect(within(list).getByRole('button', { name: 'Chez nous' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(within(list).getByRole('button', { name: 'Le chalet' }))
    await waitFor(async () => expect(within(await switcher()).getByRole('button', { name: 'Le chalet' })).toHaveAttribute('aria-pressed', 'true'))

    cleanup()
    // The choice is kept on this phone: the app opens the cottage next time.
    renderApp(fake.services, '/inventory')
    expect(await screen.findByText('Maple syrup')).toBeInTheDocument()
    expect(screen.queryByText('Milk')).not.toBeInTheDocument()

    cleanup()
    renderApp(fake.services, '/recipes')
    await waitFor(() => expect(fake.state.aiHouseholds).toContain('h3'))
    expect(fake.state.aiHouseholds).not.toContain('h1')
  })

  it('starts another household without a code and opens it', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    renderApp(fake.services, '/more/household')
    fireEvent.change(await screen.findByRole('textbox', { name: 'Name of the new household' }), { target: { value: 'Le chalet' } })
    fireEvent.click(screen.getByRole('button', { name: 'Start this household' }))
    await waitFor(() => expect(fake.state.others.map((h) => h.household.name)).toEqual(['Le chalet']))
    // The new household is open: its name is the household card's heading.
    expect(await screen.findByRole('heading', { name: 'Le chalet' })).toBeInTheDocument()
    expect(screen.getByText('Open now')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open Chez nous' })).toBeInTheDocument()
  })

  it('an invite link opened by someone already in a household waits on Home, then joins from More', async () => {
    localStorage.setItem('pendingInvite', 'ABCDEFGH')
    const fake = createFakeServices({ signedIn: true, household: true })
    renderApp(fake.services, '/')
    expect(await screen.findByText('You have an invitation to join another household.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: 'See the invitation' }))
    const code = await screen.findByRole('textbox', { name: 'Invitation code' })
    expect(code).toHaveValue('ABCDEFGH')
    fireEvent.click(screen.getByRole('button', { name: 'Join this household' }))
    expect(await screen.findByRole('heading', { name: 'Their home' })).toBeInTheDocument()
    expect(localStorage.getItem('pendingInvite')).toBeNull()
    expect(fake.state.mine?.household.name).toBe('Chez nous')

    // Joining the same household again says so.
    fireEvent.change(screen.getByRole('textbox', { name: 'Invitation code' }), { target: { value: 'ABCD-EFGH' } })
    fireEvent.click(screen.getByRole('button', { name: 'Join this household' }))
    expect(await screen.findByText('You are already in this household.')).toBeInTheDocument()
  })

  it('the invitation can be put aside', async () => {
    localStorage.setItem('pendingInvite', 'ABCDEFGH')
    renderApp(createFakeServices({ signedIn: true, household: true }).services, '/')
    fireEvent.click(await screen.findByRole('button', { name: 'Ignore the invitation' }))
    expect(screen.queryByText('You have an invitation to join another household.')).not.toBeInTheDocument()
    expect(localStorage.getItem('pendingInvite')).toBeNull()
  })

  it('leaving one household opens another instead of the setup screen', async () => {
    const fake = twoHouseholds()
    fake.state.mine!.members.push({ userId: 'u2', displayName: 'Alex', role: 'member' })
    renderApp(fake.services, '/more/household')
    fireEvent.click(await screen.findByRole('button', { name: 'Leave household' }))
    const dialog = screen.getByRole('alertdialog')
    expect(dialog).toHaveTextContent('You stay in your other households.')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Leave' }))
    expect(await screen.findByRole('heading', { name: 'Le chalet' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Set up your household' })).not.toBeInTheDocument()
  })

  it('at 5 households, says it is the most and offers no more', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.others = [2, 3, 4, 5].map((n) => ({
      household: { id: `h${n + 10}`, name: `House ${n}`, dietaryPreference: null, language: 'fr-CA' as const },
      members: [{ userId: 'u1', displayName: 'Me', role: 'owner' as const }],
    }))
    renderApp(fake.services, '/more/household')
    expect(await screen.findByText(/You are in 5 households, the most allowed/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Start this household' })).not.toBeInTheDocument()
  })

  it('reads in French', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    renderApp(twoHouseholds().services, '/more/household')
    expect(await screen.findByRole('heading', { name: 'Vos foyers' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ouvrir Le chalet' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Créer ce foyer' })).toBeInTheDocument()
  })
})

describe('what this phone keeps of each household, read without signal', () => {
  /** Chez nous is seen, then Le chalet is opened: the server answers for neither after. */
  async function openTheCottage(fake: ReturnType<typeof twoHouseholds>, path: string, seen: string, cut: () => void) {
    renderApp(fake.services, path)
    expect(await screen.findByText(seen)).toBeInTheDocument()
    cleanup()
    cut()
    renderApp(fake.services, '/')
    fireEvent.click(within(await switcher()).getByRole('button', { name: 'Le chalet' }))
    await waitFor(async () => expect(within(await switcher()).getByRole('button', { name: 'Le chalet' })).toHaveAttribute('aria-pressed', 'true'))
    cleanup()
    renderApp(fake.services, path)
  }
  const fails = () => Promise.reject(new ServiceError('network'))

  it('never shows one household’s shopping list in the other', async () => {
    const fake = twoHouseholds()
    fake.state.shoppingItems = [{ id: '1', name: 'Leeks', quantity: null, recipeTitle: null, checked: false, createdAt: '2026-12-18T00:00:00Z' }]
    await openTheCottage(fake, '/list', 'Leeks', () => (fake.services.shopping.list = fails))
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument()
    expect(screen.queryByText('Leeks')).not.toBeInTheDocument()
  })

  it('never shows one household’s saved recipes in the other', async () => {
    const fake = twoHouseholds()
    fake.state.savedRecipes = [{ id: 's1', recipe: fakeRecipe({ title: 'Onion soup' }), starred: true, createdAt: '2026-12-18T00:00:00Z' }]
    const asked = vi.fn(fails)
    await openTheCottage(fake, '/recipes/saved', 'Onion soup', () => (fake.services.recipes.saved = asked))
    await screen.findByRole('heading', { level: 1, name: 'Saved recipes' })
    await waitFor(() => expect(asked).toHaveBeenCalled())
    expect(screen.queryByText('Onion soup')).not.toBeInTheDocument()
  })
})

describe('an expiry alert for food in another household', () => {
  it('offers to open the other household', async () => {
    const fake = twoHouseholds()
    renderApp(fake.services, '/alert?items=syrup')
    expect(await screen.findByRole('heading', { name: 'This food may be in another of your households.' })).toBeInTheDocument()
    expect(screen.queryByText(/no longer in the inventory/)).not.toBeInTheDocument()
    fireEvent.click(within(await switcher()).getByRole('button', { name: 'Le chalet' }))
    expect(await screen.findByRole('heading', { name: 'Maple syrup is expiring soon!' })).toBeInTheDocument()
  })

  it('Anything to update? lets a person in several households pick whose food', async () => {
    const fake = twoHouseholds()
    renderApp(fake.services, '/eaten')
    fireEvent.click(within(await switcher()).getByRole('button', { name: /Le chalet/ }))
    await waitFor(() => expect(within(screen.getByRole('list', { name: 'Your households' })).getByRole('button', { name: /Le chalet/ })).toHaveAttribute('aria-pressed', 'true'))
    fireEvent.click(screen.getByRole('button', { name: /^Pick from the inventory/ }))
    expect(await screen.findByRole('checkbox', { name: /^Maple syrup/ })).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: /^Milk/ })).not.toBeInTheDocument()
  })
})
