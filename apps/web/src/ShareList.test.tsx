import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import i18n from './i18n'
import type { ShoppingItem } from './services/types'
import { createFakeServices } from './test/fakeServices'
import { renderApp } from './test/render'

const line = (id: string, name: string, quantity: string | null = null, checked = false): ShoppingItem => ({
  id,
  name,
  quantity,
  recipeTitle: null,
  checked,
  createdAt: `2026-12-18T00:00:0${id}Z`,
})

let shared: { title?: string; text?: string }[] = []

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
  shared = []
})

afterEach(() => {
  delete (navigator as { share?: unknown }).share
})

describe('share the shopping list', () => {
  it('sends what is left to buy, by aisle, as text; ticked lines stay out', async () => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: vi.fn(async (d: { title?: string; text?: string }) => void shared.push(d)) })
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.shoppingItems = [line('1', 'Milk', '4 L'), line('2', 'Bananas'), line('3', 'Bread', null, true)]
    renderApp(fake.services, '/list')
    fireEvent.click(await screen.findByRole('button', { name: 'Share the list' }))
    await waitFor(() => expect(shared).toHaveLength(1))
    expect(shared[0].text).toBe('Shopping List\n\nFruits and vegetables\n• Bananas\n\nDairy and eggs\n• Milk (4 L)')
  })

  it('in the Android app, its own share sheet opens (its WebView has none)', async () => {
    const share = vi.fn()
    ;(window as { KitchenAndroid?: object }).KitchenAndroid = { share }
    try {
      const fake = createFakeServices({ signedIn: true, household: true })
      fake.state.shoppingItems = [line('1', 'Milk')]
      renderApp(fake.services, '/list')
      fireEvent.click(await screen.findByRole('button', { name: 'Share the list' }))
      await waitFor(() => expect(share).toHaveBeenCalledWith('Shopping List', expect.stringContaining('• Milk')))
    } finally {
      delete (window as { KitchenAndroid?: object }).KitchenAndroid
    }
  })

  it('without a share sheet, copies it and says so; nothing to buy, no button', async () => {
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.shoppingItems = [line('1', 'Milk')]
    const view = renderApp(fake.services, '/list')
    fireEvent.click(await screen.findByRole('button', { name: 'Share the list' }))
    expect(await screen.findByText('Copied: paste it in a message.')).toBeInTheDocument()
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('• Milk'))
    view.unmount()

    fake.state.shoppingItems = [line('1', 'Milk', null, true)]
    renderApp(fake.services, '/list')
    await screen.findByText('0 items to buy')
    expect(screen.queryByRole('button', { name: 'Share the list' })).not.toBeInTheDocument()
  })
})
