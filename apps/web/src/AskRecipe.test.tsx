import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { ServiceError } from './services/types'
import { createFakeServices, fakeRecipe } from './test/fakeServices'
import { openMore } from './test/more'
import { renderApp } from './test/render'

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})

const pancakes = fakeRecipe({
  title: 'Pancakes',
  servings: 4,
  ingredients: [
    { name: 'Flour', quantity: '1 1/2 cups', status: 'missing', itemId: null },
    { name: 'Cream', quantity: '1 cup', status: 'missing', itemId: null },
  ],
  steps: ['Mix.', 'Cook.'],
})

async function openCard() {
  const fake = createFakeServices({ signedIn: true, household: true })
  fake.state.savedRecipes = [{ id: 's1', recipe: pancakes, starred: false, createdAt: '2026-12-01T00:00:00Z' }]
  renderApp(fake.services, '/recipes/saved')
  fireEvent.click(await screen.findByRole('button', { name: /^Pancakes/ }))
  const card = screen.getByRole('article', { name: 'Pancakes' })
  return { fake, card }
}

describe('ask about the recipe', () => {
  it('sends the question with the recipe as shown and shows the answer; another question can follow', async () => {
    const { fake, card } = await openCard()
    fireEvent.click(within(card).getByRole('button', { name: 'More servings' }))
    openMore(card)
    fireEvent.click(within(card).getByRole('button', { name: 'Ask Chef Popote' }))
    const panel = within(card).getByRole('region', { name: 'A question for Chef Popote' })
    const ask = within(panel).getByRole('button', { name: 'Ask' })
    expect(ask).toBeDisabled()
    await waitFor(() => expect(within(panel).getByRole('textbox', { name: 'Your question' })).toHaveFocus())
    expect(within(panel).getByText(/one of today’s recipe requests/)).toBeInTheDocument()

    fake.state.askAnswers = ['Yes: use your Milk 2%.\n- 250 mL milk\n- 1 tbsp butter']
    fireEvent.change(within(panel).getByRole('textbox', { name: 'Your question' }), { target: { value: '  Can I replace the cream?  ' } })
    fireEvent.click(ask)
    expect(await within(panel).findByText(/^Yes: use your Milk 2%\./)).toBeInTheDocument()
    expect(within(panel).getByText('You asked: “Can I replace the cream?”')).toBeInTheDocument()
    expect(within(panel).getByText('1 of 40 recipe requests used today by your household.')).toBeInTheDocument()
    // The question goes with the card as shown: 5 servings, in metric.
    expect(fake.state.askCalls).toEqual([{ title: 'Pancakes', question: 'Can I replace the cream?', servings: 5 }])
    expect(fake.state.recipeAiCalls).toBe(1)

    const next = within(panel).getByRole('textbox', { name: 'Another question' })
    expect(next).toHaveValue('')
    fireEvent.change(next, { target: { value: 'Can I freeze them?' } })
    fireEvent.click(within(panel).getByRole('button', { name: 'Ask' }))
    expect(await within(panel).findByText('About Pancakes: yes, use what you have.')).toBeInTheDocument()
    expect(within(panel).queryByText(/^Yes: use your Milk/)).not.toBeInTheDocument()

    fireEvent.click(within(panel).getByRole('button', { name: 'Close' }))
    expect(within(card).queryByRole('region', { name: 'A question for Chef Popote' })).not.toBeInTheDocument()
    await waitFor(() => expect(within(card).getByRole('button', { name: 'Ask Chef Popote' })).toHaveFocus())
  })

  it('says when the day’s recipe requests are used up, or the AI is busy, and keeps the question', async () => {
    const { fake, card } = await openCard()
    openMore(card)
    fireEvent.click(within(card).getByRole('button', { name: 'Ask Chef Popote' }))
    const box = within(card).getByRole('textbox', { name: 'Your question' })
    fake.state.askAnswers = [new ServiceError('household_limit'), new ServiceError('ai_busy')]
    fireEvent.change(box, { target: { value: 'Can I replace the cream?' } })
    fireEvent.click(within(card).getByRole('button', { name: 'Ask' }))
    expect(await within(card).findByRole('alert')).toHaveTextContent('used today’s recipe requests')
    expect(box).toHaveValue('Can I replace the cream?')
    fireEvent.click(within(card).getByRole('button', { name: 'Ask' }))
    await waitFor(() => expect(within(card).getByRole('alert')).toHaveTextContent(i18n.t('errors.ai_busy')))
  })

  it('in French', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    const { card } = await openCard()
    openMore(card)
    fireEvent.click(within(card).getByRole('button', { name: 'Demander à Chef Popote' }))
    const panel = within(card).getByRole('region', { name: 'Une question pour Chef Popote' })
    fireEvent.change(within(panel).getByRole('textbox', { name: 'Votre question' }), { target: { value: 'Puis-je remplacer la crème?' } })
    fireEvent.click(within(panel).getByRole('button', { name: 'Demander' }))
    expect((await within(panel).findByText(/^Votre question\s*:/)).textContent).toBe('Votre question\u00a0: «\u00a0Puis-je remplacer la crème?\u00a0»')
  })
})

describe('ask about the recipe while cooking', () => {
  it('cooking mode has the same question panel', async () => {
    const { fake, card } = await openCard()
    fireEvent.click(within(card).getByRole('button', { name: i18n.t('cooking.open') }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ask Chef Popote' }))
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Your question' }), { target: { value: 'The batter is too thick?' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ask' }))
    expect(await within(dialog).findByText('About Pancakes: yes, use what you have.')).toBeInTheDocument()
    expect(fake.state.askCalls.map((c) => c.question)).toEqual(['The batter is too thick?'])
  })
})
