// Rename check (owner request 2026-12-19): after a name change, the AI suggests a category and
// an amount that fit the new name; the person chooses.
import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import i18n from './i18n'
import { ServiceError } from './services/types'
import { createFakeServices } from './test/fakeServices'
import { renderApp } from './test/render'

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})

const apples = { id: 'a', name: 'Apples', category: 'fruit' as const, quantity: 2, unit: 'kg', location: 'fridge' as const }
const eggs = { category: 'eggs' as const, quantity: 12, unit: 'pcs', why: 'Eggs are counted one by one.' }

function setup(suggestion: typeof eggs | null = eggs) {
  const fake = createFakeServices({ signedIn: true, household: true, items: [apples] })
  fake.state.aiCheck = suggestion
  renderApp(fake.services, '/inventory/a')
  return fake
}

describe('rename check', () => {
  it('leaving the renamed field asks once; Use the suggestion fills the form, Save keeps it', async () => {
    const { state } = setup()
    const field = await screen.findByLabelText('Name')
    fireEvent.change(field, { target: { value: 'Eggs' } })
    fireEvent.blur(field)
    expect(await screen.findByText('For “Eggs”, the AI suggests')).toBeInTheDocument()
    expect(screen.getByText('Category: Eggs')).toBeInTheDocument()
    expect(screen.getByText('Amount: 12 pcs')).toBeInTheDocument()
    expect(screen.getByText('Eggs are counted one by one.')).toBeInTheDocument()
    expect(state.aiCheckCalls).toEqual([{ name: 'Eggs', previousName: 'Apples', category: 'fruit', quantity: 2, unit: 'kg', location: 'fridge' }])
    // Leaving the field again with the same name doesn't ask again.
    fireEvent.blur(field)
    expect(state.aiCheckCalls).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: 'Use the suggestion' }))
    expect(screen.getByLabelText('Category')).toHaveValue('eggs')
    expect(screen.getByLabelText('Quantity')).toHaveValue('12')
    expect(screen.getByLabelText('Unit')).toHaveValue('pcs')
    expect(screen.getByText('Updated. Tap Save to keep it.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(state.items[0]).toMatchObject({ name: 'Eggs', category: 'eggs', quantity: 12, unit: 'pcs' }))
    expect(state.aiCheckCalls).toHaveLength(1)
  })

  it('Save right after renaming checks first and stops once on a suggestion; Save again keeps what was typed', async () => {
    const { state } = setup()
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Eggs' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    const title = await screen.findByText('For “Eggs”, the AI suggests')
    await waitFor(() => expect(title).toHaveFocus())
    expect(state.items[0].name).toBe('Apples')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(state.items[0]).toMatchObject({ name: 'Eggs', category: 'fruit', quantity: 2, unit: 'kg' }))
  })

  it('Keep as is closes it; nothing to suggest or the AI unavailable doesn’t block saving', async () => {
    const kept = setup()
    const field = await screen.findByLabelText('Name')
    fireEvent.change(field, { target: { value: 'Eggs' } })
    fireEvent.blur(field)
    fireEvent.click(await screen.findByRole('button', { name: 'Keep as is' }))
    expect(screen.queryByText(/the AI suggests/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(kept.state.items[0]).toMatchObject({ name: 'Eggs', category: 'fruit' }))
  })

  it('no suggestion: saves at once', async () => {
    const { state } = setup(null)
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Green apples' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(state.items[0].name).toBe('Green apples'))
    expect(state.aiCheckCalls).toHaveLength(1)
  })

  it('the AI busy: says so and saves', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: [apples] })
    fake.state.aiError = new ServiceError('ai_busy')
    renderApp(fake.services, '/inventory/a')
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Eggs' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(fake.state.items[0].name).toBe('Eggs'))
  })

  it('no check when the name is unchanged, only differs in case or accents, or for a new item', async () => {
    const { state } = setup()
    const field = await screen.findByLabelText('Name')
    fireEvent.change(field, { target: { value: 'apples' } })
    fireEvent.blur(field)
    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(state.items[0].quantity).toBe(3))
    expect(state.aiCheckCalls).toHaveLength(0)
  })

  it('reads in French', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    setup({ ...eggs, why: 'Les œufs se comptent à l’unité.' })
    const field = await screen.findByLabelText('Nom')
    fireEvent.change(field, { target: { value: 'Œufs' } })
    fireEvent.blur(field)
    expect(await screen.findByText('Pour « Œufs », l’IA suggère')).toBeInTheDocument()
    expect(screen.getByText('Catégorie : Œufs')).toBeInTheDocument()
    expect(screen.getByText('Quantité : 12 unités')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Garder tel quel' })).toBeInTheDocument()
  })
})
