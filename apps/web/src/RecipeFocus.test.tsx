import { beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { clearMemory } from './lib/memory'
import { createFakeServices, fakeRecipe } from './test/fakeServices'
import { renderApp } from './test/render'
import { nextDays } from './lib/week'
import { startTimer, clearRung } from './state/cookTimers'

const food = [{ id: 'chicken', name: 'Chicken', location: 'fridge' as const }]

beforeEach(async () => {
  localStorage.clear()
  sessionStorage.clear()
  clearMemory()
  await act(() => i18n.changeLanguage('en'))
})

async function openRecipes(opts: Parameters<typeof createFakeServices>[0] = {}, path = '/recipes') {
  const fake = createFakeServices({ signedIn: true, household: true, items: food, ...opts })
  renderApp(fake.services, path)
  return fake
}
const firstCard = async () => (await screen.findAllByRole('article'))[0]
const focus = () => screen.queryByRole('dialog', { name: /.+/ })

async function openFull(card: HTMLElement) {
  fireEvent.click(within(card).getByRole('button', { name: 'See the whole recipe' }))
  return screen.findByRole('dialog')
}

describe('a recipe card full screen', () => {
  it('opens with a tap on the card, all the steps shown, and Back closes it', async () => {
    await openRecipes()
    const card = await firstCard()
    fireEvent.click(within(card).getByRole('heading', { level: 3 }))
    const full = await screen.findByRole('dialog')
    expect(within(full).getByText('Steps').closest('details')).toBeNull()
    expect(within(full).getByText('Cook.')).toBeVisible()
    act(() => window.history.back())
    await waitFor(() => expect(focus()).toBeNull())
    expect(screen.getAllByRole('article')[0]).toBe(card)
  })

  it('does not open from a button on the card, and keeps the servings when closed', async () => {
    await openRecipes()
    const card = await firstCard()
    fireEvent.click(within(card).getByRole('button', { name: /more servings|add a serving/i }))
    expect(focus()).toBeNull()
    const full = await openFull(card)
    const servings = within(full).getByRole('status', { name: '' }).textContent
    fireEvent.click(within(full).getByRole('button', { name: 'Close the recipe' }))
    await waitFor(() => expect(focus()).toBeNull())
    expect(within(card).getByRole('group', { name: /servings/i }).textContent).toContain(servings)
  })

  it('Escape in cooking mode closes cooking mode only', async () => {
    await openRecipes()
    const full = await openFull(await firstCard())
    fireEvent.click(within(full).getByRole('button', { name: 'Cooking mode' }))
    const cooking = await screen.findByRole('dialog', { name: /^Cooking mode:/ })
    fireEvent.keyDown(within(cooking).getByRole('button', { name: 'Close cooking mode' }), { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /^Cooking mode:/ })).toBeNull())
    expect(focus()).not.toBeNull()
  })

  it('edits a suggestion not saved yet: it is saved, and the card shows the change', async () => {
    const fake = await openRecipes()
    const card = await firstCard()
    const full = await openFull(card)
    fireEvent.click(within(full).getByRole('button', { name: 'Edit the recipe' }))
    const step = await within(full).findByRole('textbox', { name: 'Step 1' })
    fireEvent.change(step, { target: { value: 'Simmer slowly.' } })
    fireEvent.click(within(full).getByRole('button', { name: 'Save the changes' }))
    await waitFor(() => expect(within(full).queryByRole('textbox', { name: 'Step 1' })).toBeNull())
    expect(within(full).getByText('Simmer slowly.')).toBeVisible()
    const saved = await fake.services.recipes.saved('h1')
    expect(saved).toHaveLength(1)
    expect(saved[0].starred).toBe(false)
    expect(saved[0].recipe.steps[0]).toBe('Simmer slowly.')
  })

  it('Cancel leaves the form without keeping what was typed', async () => {
    const fake = await openRecipes()
    const full = await openFull(await firstCard())
    const edit = () => fireEvent.click(within(full).getByRole('button', { name: 'Edit the recipe' }))
    edit()
    fireEvent.change(await within(full).findByRole('textbox', { name: 'Step 1' }), { target: { value: 'Nope.' } })
    fireEvent.click(within(full).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(within(full).queryByRole('textbox', { name: 'Step 1' })).toBeNull())
    edit()
    expect(await within(full).findByRole('textbox', { name: 'Step 1' })).toHaveValue('Cook.')
    expect(await fake.services.recipes.saved('h1')).toHaveLength(0)
  })

  it('edits a saved recipe from the saved list without leaving it', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    await fake.services.recipes.save('h1', fakeRecipe({ title: 'Soup' }), true)
    renderApp(fake.services, '/recipes/saved')
    fireEvent.click(await screen.findByRole('button', { name: /Soup/, expanded: false }))
    const full = await openFull(await firstCard())
    fireEvent.click(within(full).getByRole('button', { name: 'Edit the recipe' }))
    fireEvent.change(await within(full).findByRole('textbox', { name: 'Name' }), { target: { value: 'Leek soup' } })
    fireEvent.click(within(full).getByRole('button', { name: 'Save the changes' }))
    await waitFor(() => expect(screen.getByRole('article', { name: 'Leek soup' })).toBeVisible())
    expect((await fake.services.recipes.saved('h1')).map((s) => s.recipe.title)).toEqual(['Leek soup'])
  })

  const editStep = async (full: HTMLElement, value: string) => {
    fireEvent.click(within(full).getByRole('button', { name: 'Edit the recipe' }))
    fireEvent.change(await within(full).findByRole('textbox', { name: 'Step 1' }), { target: { value } })
  }
  const save = (full: HTMLElement, name = 'Save the changes') => fireEvent.click(within(full).getByRole('button', { name }))

  it('keeps the form when the other phone saved the same suggestion first', async () => {
    const fake = await openRecipes()
    const card = await firstCard()
    const full = await openFull(card)
    await editStep(full, 'Mine.')
    await fake.services.recipes.save('h1', fakeRecipe({ title: card.getAttribute('aria-label')!, steps: ['Theirs.'] }), false)
    save(full)
    expect(await within(full).findByText(i18n.t('errors.saved_exists'))).toBeInTheDocument()
    expect(within(full).getByRole('textbox', { name: 'Step 1' })).toHaveValue('Mine.')
  })

  it('writes a correction over its own first save whose answer was lost', async () => {
    const fake = await openRecipes()
    const full = await openFull(await firstCard())
    await editStep(full, 'First.')
    fake.state.lostAnswers = 1
    save(full)
    await within(full).findByRole('alert')
    fireEvent.change(within(full).getByRole('textbox', { name: 'Step 1' }), { target: { value: 'Corrected.' } })
    save(full)
    await waitFor(() => expect(within(full).queryByRole('textbox', { name: 'Step 1' })).toBeNull())
    expect((await fake.services.recipes.saved('h1')).map((s) => s.recipe.steps[0])).toEqual(['Corrected.'])
  })

  it('keeps what was typed when the recipe is removed on the other phone, and says so', async () => {
    const fake = await openRecipes()
    const card = await firstCard()
    await fake.services.recipes.save('h1', fakeRecipe({ title: card.getAttribute('aria-label')! }), false)
    act(() => void window.dispatchEvent(new Event('online')))
    fireEvent.click(within(card).getByRole('button', { name: 'Save recipe' }))
    await waitFor(() => expect(within(card).queryByRole('button', { name: 'Save recipe' })).toBeNull())
    const full = await openFull(card)
    await editStep(full, 'Typed.')
    const [saved] = await fake.services.recipes.saved('h1')
    await fake.services.recipes.unsave(saved.id)
    save(full)
    expect(await within(full).findByText(/no longer saved/)).toBeInTheDocument()
    expect(within(full).getByRole('textbox', { name: 'Step 1' })).toHaveValue('Typed.')
    save(full)
    await waitFor(() => expect(within(full).queryByRole('textbox', { name: 'Step 1' })).toBeNull())
    expect((await fake.services.recipes.saved('h1')).map((s) => [s.recipe.steps[0], s.starred])).toEqual([['Typed.', false]])
  })

  it('shows a running timer and lets it be removed', async () => {
    await openRecipes({})
    const full = await openFull(await firstCard())
    act(() => startTimer('Chicken soup', 0, { seconds: 600, label: '10 minutes' }))
    expect(await within(full).findByRole('region', { name: 'Timers' })).toHaveTextContent('Chicken soup')
    clearRung('Chicken soup')
    fireEvent.click(within(full).getByRole('button', { name: /10 minutes/ }))
    await waitFor(() => expect(within(full).queryByRole('region', { name: 'Timers' })).toBeNull())
  })

  it('leaves no dead Back press when closed with X while the form is open', async () => {
    await openRecipes()
    const full = await openFull(await firstCard())
    fireEvent.click(within(full).getByRole('button', { name: 'Edit the recipe' }))
    await within(full).findByRole('textbox', { name: 'Step 1' })
    fireEvent.click(within(full).getByRole('button', { name: 'Close the recipe' }))
    await waitFor(() => expect((window.history.state as { overlay?: string } | null)?.overlay).toBeUndefined())
    expect(focus()).toBeNull()
  })

  // The phone was on another app: the lists are read again.
  const comeBack = async () => {
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')))
  }
  const savedRows = (fake: Awaited<ReturnType<typeof openRecipes>>) => fake.services.recipes.saved('h1')

  it('corrects its own lost first save after the list was read again, also under a new name', async () => {
    for (const rename of [false, true]) {
      clearMemory()
      const fake = await openRecipes()
      const full = await openFull(await firstCard())
      await editStep(full, 'First.')
      fake.state.lostAnswers = 1
      save(full)
      await within(full).findByRole('alert')
      await comeBack()
      if (rename) fireEvent.change(within(full).getByRole('textbox', { name: 'Name' }), { target: { value: 'Other name' } })
      fireEvent.change(within(full).getByRole('textbox', { name: 'Step 1' }), { target: { value: 'Corrected.' } })
      save(full)
      await waitFor(() => expect(within(full).queryByRole('textbox', { name: 'Step 1' })).toBeNull())
      expect((await savedRows(fake)).map((s) => s.recipe.steps[0])).toEqual(['Corrected.'])
      cleanup()
    }
  })

  it('saves a suggestion as adjusted for the chosen meat', async () => {
    const g = (name: string, quantity: string) => ({ name, quantity, status: 'missing' as const, itemId: null })
    const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 'b', name: 'Ground beef', category: 'meat' }] })
    const tacos = fakeRecipe({ title: 'Tacos', ingredients: [g('Meat', '500 g')], steps: ['Cook the meat.'] })
    fake.state.recipeAnswers = [[tacos]]
    fake.state.editAnswers = [{ recipe: { ...tacos, ingredients: [g('Ground beef', '500 g')], steps: ['Brown the beef to 71 °C.'] }, changes: ['Beef.'] }]
    renderApp(fake.services, '/recipes')
    fireEvent.click(within(await screen.findByRole('region', { name: 'Which meat will you use?' })).getByRole('button', { name: 'Ground beef' }))
    await screen.findByText('Adjusted for this time: Ground beef')
    const full = await openFull(await firstCard())
    fireEvent.click(within(full).getByRole('button', { name: 'Edit the recipe' }))
    expect(await within(full).findByRole('textbox', { name: 'Step 1' })).toHaveValue('Brown the beef to 71 °C.')
    save(full)
    await waitFor(async () => expect((await savedRows(fake)).map((s) => s.recipe.ingredients[0].name)).toEqual(['Ground beef']))
  })

  it('says a saved recipe was removed elsewhere while its form was open in the list', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    const saved = await fake.services.recipes.save('h1', fakeRecipe({ title: 'Soup' }), true)
    renderApp(fake.services, '/recipes/saved')
    fireEvent.click(await screen.findByRole('button', { name: /Soup/, expanded: false }))
    const full = await openFull(await firstCard())
    fireEvent.click(within(full).getByRole('button', { name: 'Edit the recipe' }))
    await within(full).findByRole('textbox', { name: 'Step 1' })
    await fake.services.recipes.unsave(saved.id)
    await comeBack()
    expect(await screen.findByText(/“Soup” was removed from the saved recipes/)).toBeInTheDocument()
  })

  it('keeps a planned meal and its form when the other phone takes it off the week plan', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    const saved = await fake.services.recipes.save('h1', fakeRecipe({ title: 'Soup' }), true)
    await fake.services.recipes.planMeal('h1', saved.id, nextDays()[0], 'supper', false)
    renderApp(fake.services, '/recipes/week')
    fireEvent.click(await screen.findByRole('button', { name: /Soup/, expanded: false }))
    const full = await openFull(await firstCard())
    await editStep(full, 'Typed.')
    fake.state.mealPlan = []
    await comeBack()
    expect(within(full).getByRole('textbox', { name: 'Step 1' })).toHaveValue('Typed.')
    save(full)
    await waitFor(async () => expect((await savedRows(fake))[0].recipe.steps[0]).toBe('Typed.'))
  })

  it('keeps a planned recipe removed elsewhere, open to read or with its form, without crashing', async () => {
    for (const typing of [false, true]) {
      clearMemory()
      localStorage.clear()
      const fake = createFakeServices({ signedIn: true, household: true, items: food })
      const saved = await fake.services.recipes.save('h1', fakeRecipe({ title: 'Soup' }), true)
      await fake.services.recipes.planMeal('h1', saved.id, nextDays()[0], 'supper', false)
      renderApp(fake.services, '/recipes/week')
      fireEvent.click(await screen.findByRole('button', { name: /Soup/, expanded: false }))
      const full = await openFull(await firstCard())
      if (typing) await editStep(full, 'Typed.')
      await fake.services.recipes.unsave(saved.id)
      await comeBack()
      expect(screen.queryByText(/Something went wrong/)).toBeNull()
      if (typing) {
        expect(within(full).getByRole('textbox', { name: 'Step 1' })).toHaveValue('Typed.')
        save(full)
        await waitFor(async () => expect((await savedRows(fake)).map((r) => r.recipe.steps[0])).toEqual(['Typed.']))
      } else {
        expect(within(full).getByText('Cook.')).toBeVisible()
      }
      cleanup()
    }
  })
})
