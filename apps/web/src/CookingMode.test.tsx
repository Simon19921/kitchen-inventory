import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StrictMode } from 'react'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import i18n from './i18n'
import { createFakeServices, fakeRecipe } from './test/fakeServices'
import { Root } from './Root'
import { renderApp } from './test/render'

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})
afterEach(() => {
  Reflect.deleteProperty(navigator, 'wakeLock')
})

const recipe = fakeRecipe({
  title: 'Chicken soup',
  servings: 2,
  ingredients: [
    { name: 'Chicken', quantity: '500 g', status: 'have', itemId: 'chicken' },
    { name: 'Leek', quantity: '1', status: 'missing', itemId: null },
    { name: 'Salt', quantity: 'to taste', status: 'staple', itemId: null },
  ],
  steps: ['Brown the chicken.', 'Add the leek and water.', 'Simmer 20 minutes.'],
})

function open(role?: 'owner' | 'recipes') {
  const fake = createFakeServices({
    signedIn: true,
    household: true,
    myRole: role,
    items: [{ id: 'chicken', name: 'Chicken', quantity: 1, unit: 'kg', location: 'fridge' }],
  })
  fake.state.recipeAnswers = [[recipe]]
  renderApp(fake.services, '/recipes')
  return fake
}

describe('servings', () => {
  it('more servings scale the amounts, the shopping list and I made it; Back to resets', async () => {
    const fake = open()
    const card = await screen.findByRole('article', { name: 'Chicken soup' })
    const servings = within(card).getByRole('group', { name: 'Servings' })
    expect(within(servings).getByText('2 servings')).toBeInTheDocument()
    fireEvent.click(within(servings).getByRole('button', { name: 'More servings' }))
    fireEvent.click(within(servings).getByRole('button', { name: 'More servings' }))
    expect(within(servings).getByText('4 servings')).toBeInTheDocument()
    expect(within(card).getByText('Chicken (1000 g)')).toBeInTheDocument()
    expect(within(card).getByText('Leek (2)')).toBeInTheDocument()

    fireEvent.click(within(card).getByRole('button', { name: /^Add 1 to list/ }))
    await waitFor(() => expect(fake.state.shoppingItems.map((i) => [i.name, i.quantity])).toEqual([['Leek', '2']]))

    fireEvent.click(within(card).getByRole('button', { name: 'I made it' }))
    const panel = within(card).getByRole('region', { name: 'What’s left after cooking?' })
    expect(within(panel).getByText('Fridge · Had 1 kg · the recipe uses 1000 g')).toBeInTheDocument()
    fireEvent.click(within(panel).getByRole('button', { name: 'Cancel' }))

    fireEvent.click(within(servings).getByRole('button', { name: 'Back to 2' }))
    expect(within(card).getByText('Chicken (500 g)')).toBeInTheDocument()
    expect(within(servings).getByRole('button', { name: 'Fewer servings' })).toBeEnabled()
    fireEvent.click(within(servings).getByRole('button', { name: 'Fewer servings' }))
    expect(within(servings).getByRole('button', { name: 'Fewer servings' })).toBeDisabled()
    expect(within(card).getByText('Chicken (250 g)')).toBeInTheDocument()
  })
})

describe('household usual portions', () => {
  it('is set in More → Food and recipes, by managers only', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    renderApp(fake.services, '/more/food')
    const select = await screen.findByRole('combobox', { name: 'Usual servings' })
    expect(select).toHaveValue('')
    fireEvent.change(select, { target: { value: '6' } })
    expect(await screen.findByRole('status')).toHaveTextContent('Saved')
    expect(fake.state.mine?.household.defaultServings).toBe(6)
    expect(select).toHaveValue('6')
  })

  it('a member sees it but can’t change it', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, myRole: 'member' })
    renderApp(fake.services, '/more/food')
    expect(await screen.findByRole('combobox', { name: 'Usual servings' })).toBeDisabled()
  })

  it('recipe cards open at the household’s portions; Back to shows the recipe’s own', async () => {
    const fake = open()
    await fake.services.households.update('h1', { defaultServings: 6 })
    const card = await screen.findByRole('article', { name: 'Chicken soup' })
    const servings = within(card).getByRole('group', { name: 'Servings' })
    expect(within(servings).getByText('6 servings')).toBeInTheDocument()
    expect(within(card).getByText('Chicken (1500 g)')).toBeInTheDocument()
    fireEvent.click(within(servings).getByRole('button', { name: 'Back to 2' }))
    expect(within(card).getByText('Chicken (500 g)')).toBeInTheDocument()
  })
})

describe('cooking mode', () => {
  it('reads a step aloud with the phone’s voice, in the app’s language, and stops on close (2026-12-21)', async () => {
    const spoken: { text: string; lang: string }[] = []
    let cancelled = 0
    const w = window as unknown as { speechSynthesis?: object; SpeechSynthesisUtterance?: unknown }
    w.SpeechSynthesisUtterance = class { lang = ''; constructor(public text: string) {} }
    w.speechSynthesis = { speak: (u: { text: string; lang: string }) => spoken.push({ text: u.text, lang: u.lang }), cancel: () => cancelled++ }
    try {
      open()
      const card = await screen.findByRole('article', { name: 'Chicken soup' })
      fireEvent.click(within(card).getByRole('button', { name: 'Cooking mode' }))
      const dialog = screen.getByRole('dialog', { name: 'Cooking mode: Chicken soup' })
      fireEvent.click(within(dialog).getByRole('button', { name: 'Read aloud, step 1' }))
      expect(spoken).toHaveLength(1)
      expect(spoken[0].lang).toBe('en-CA')
      expect(spoken[0].text.length).toBeGreaterThan(0)
      const before = cancelled
      fireEvent.click(within(dialog).getByRole('button', { name: /Close/ }))
      await waitFor(() => expect(cancelled).toBeGreaterThan(before))
    } finally {
      delete w.speechSynthesis
      delete w.SpeechSynthesisUtterance
    }
  })

  it('scrolled away from the current step, a bubble goes back to it (owner request 2026-12-22)', async () => {
    let tell: (isIntersecting: boolean, top: number) => void = () => {}
    const watched: string[] = []
    vi.stubGlobal('IntersectionObserver', class {
      constructor(cb: (e: object[]) => void) {
        tell = (isIntersecting, top) => act(() => cb([{ isIntersecting, boundingClientRect: { top }, rootBounds: { top: 100 } }]))
      }
      observe(el: Element) { watched.push(el.id) }
      disconnect() {}
    })
    const scrolled: string[] = []
    const real = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function () { scrolled.push(this.id) }
    try {
      open()
      const card = await screen.findByRole('article', { name: 'Chicken soup' })
      fireEvent.click(within(card).getByRole('button', { name: 'Cooking mode' }))
      const dialog = screen.getByRole('dialog')
      const back = () => within(dialog).queryByRole('button', { name: /^Back to step/ })
      // Reading the ingredients first: nothing to go back to. Scrolled past step 1: back to it.
      tell(false, 900)
      expect(back()).toBeNull()
      tell(false, -300)
      expect(back()).toHaveTextContent('Back to step 1')
      tell(true, 200)
      expect(back()).toBeNull()

      // Step 1 done: step 2 is the current one, also from further up.
      const steps = within(within(dialog).getByRole('region', { name: 'Steps' })).getAllByRole('checkbox')
      fireEvent.click(steps[0])
      expect(watched.at(-1)).toBe('cook-step-1')
      tell(false, 900)
      scrolled.length = 0
      fireEvent.click(back()!)
      expect(back()).toHaveTextContent('Back to step 2')
      expect(scrolled).toEqual(['cook-step-1'])
      expect(steps[1]).toHaveFocus()
      tell(true, 300)
      expect(back()).toBeNull()
    } finally {
      Element.prototype.scrollIntoView = real
      vi.unstubAllGlobals()
    }
  })

  it('has no Read aloud where the browser has no voice', async () => {
    open()
    const card = await screen.findByRole('article', { name: 'Chicken soup' })
    fireEvent.click(within(card).getByRole('button', { name: 'Cooking mode' }))
    expect(within(screen.getByRole('dialog')).queryByRole('button', { name: /aloud/ })).toBeNull()
  })

  it('in the Android app, asks the app to keep the screen on, and lets go on close', async () => {
    const calls: [string, boolean][] = []
    const app = window as { KitchenAndroid?: object; KitchenAndroidKey?: string }
    app.KitchenAndroid = { keepScreenOn: (key: string, on: boolean) => calls.push([key, on]) }
    app.KitchenAndroidKey = 'k'
    try {
      open()
      const card = await screen.findByRole('article', { name: 'Chicken soup' })
      fireEvent.click(within(card).getByRole('button', { name: 'Cooking mode' }))
      const dialog = screen.getByRole('dialog', { name: 'Cooking mode: Chicken soup' })
      expect(await within(dialog).findByText('The screen stays on while you cook.')).toBeInTheDocument()
      expect(calls).toEqual([['k', true]])
      fireEvent.click(within(dialog).getByRole('button', { name: /Close/ }))
      await waitFor(() => expect(calls).toEqual([['k', true], ['k', false]]))
    } finally {
      delete app.KitchenAndroid
      delete app.KitchenAndroidKey
    }
  })

  it('shows everything on one page, ticks off ingredients and steps, keeps the screen on, and ends with I made it', async () => {
    const release = vi.fn(async () => {})
    const request = vi.fn(async () => ({ release }))
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true })
    open()
    const card = await screen.findByRole('article', { name: 'Chicken soup' })
    fireEvent.click(within(card).getByRole('button', { name: 'More servings' }))
    fireEvent.click(within(card).getByRole('button', { name: 'Cooking mode' }))

    const dialog = screen.getByRole('dialog', { name: 'Cooking mode: Chicken soup' })
    const page = screen.getByRole('main', { hidden: true }).closest('body > *')
    expect(page).toHaveAttribute('inert')
    expect(within(dialog).getByRole('heading', { name: 'Ingredients for 3 servings' })).toHaveFocus()
    expect(within(dialog).getByText('· 750 g')).toBeInTheDocument()
    expect(within(dialog).getByText('Not in your inventory')).toBeInTheDocument()
    expect(await within(dialog).findByText('The screen stays on while you cook.')).toBeInTheDocument()
    expect(request).toHaveBeenCalledWith('screen')

    // Every step on the same page; the first is "now".
    const steps = within(dialog).getAllByRole('listitem').filter((li) => li.id.startsWith('cook-step-'))
    expect(steps.map((li) => li.textContent)).toEqual([
      expect.stringContaining('Brown the chicken.'),
      expect.stringContaining('Add the leek and water.'),
      expect.stringContaining('Simmer 20 minutes.'),
    ])
    expect(steps[0]).toHaveAttribute('aria-current', 'step')
    // A step shows the ingredients it uses.
    expect(within(steps[0]).getByText('Chicken · 750 g')).toBeInTheDocument()
    expect(within(steps[1]).getByText('Leek · 1 ½')).toBeInTheDocument()

    fireEvent.click(within(dialog).getByRole('checkbox', { name: /Chicken/ }))
    expect(within(dialog).getByRole('button', { name: 'Ingredients 1/3' })).toBeInTheDocument()
    fireEvent.click(within(steps[0]).getByRole('checkbox'))
    expect(steps[0]).not.toHaveAttribute('aria-current')
    expect(steps[1]).toHaveAttribute('aria-current', 'step')
    expect(within(dialog).getByRole('button', { name: 'Steps 1/3' })).toBeInTheDocument()

    fireEvent.click(within(dialog).getByRole('button', { name: 'I made it' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(page).not.toHaveAttribute('inert')
    await waitFor(() => expect(release).toHaveBeenCalled())
    const panel = within(card).getByRole('region', { name: 'What’s left after cooking?' })
    expect(within(panel).getByText('Fridge · Had 1 kg · the recipe uses 750 g')).toBeInTheDocument()

    // Ticks are still there when cooking mode opens again.
    fireEvent.click(within(panel).getByRole('button', { name: 'Cancel' }))
    fireEvent.click(within(card).getByRole('button', { name: 'Cooking mode' }))
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Steps 1/3' })).toBeInTheDocument()
  })

  it('a time in a step starts a timer that counts down, pauses, and rings', async () => {
    vi.useFakeTimers()
    const vibrate = vi.fn()
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true })
    try {
      open()
      const card = await vi.waitFor(() => screen.getByRole('article', { name: 'Chicken soup' }))
      fireEvent.click(within(card).getByRole('button', { name: 'Cooking mode' }))
      const dialog = screen.getByRole('dialog')
      fireEvent.click(within(dialog).getByRole('button', { name: 'Start a 20 min timer' }))
      const bar = within(dialog).getByRole('region', { name: 'Timers' })
      expect(within(bar).getByText('20:00')).toBeInTheDocument()
      // The note is in the timer's step, not in the bar that is always in view.
      expect(within(dialog).getByText(/^Timers keep going/).closest('li')).toHaveAttribute('id', 'cook-step-2')
      act(() => vi.advanceTimersByTime(60_000))
      expect(within(bar).getByText('19:00')).toBeInTheDocument()
      fireEvent.click(within(bar).getByRole('button', { name: 'Pause' }))
      act(() => vi.advanceTimersByTime(60_000))
      expect(within(bar).getByText('19:00')).toBeInTheDocument()
      fireEvent.click(within(bar).getByRole('button', { name: 'Resume' }))
      act(() => vi.advanceTimersByTime(19 * 60_000 + 500))
      expect(within(bar).getByText('Time’s up')).toBeInTheDocument()
      expect(within(dialog).getByRole('alert')).toHaveTextContent('The 20 min timer for step 3 is done.')
      expect(vibrate).toHaveBeenCalled()
      fireEvent.click(within(bar).getByRole('button', { name: 'Remove the 20 min timer, step 3' }))
      expect(within(dialog).queryByRole('region', { name: 'Timers' })).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
      Reflect.deleteProperty(navigator, 'vibrate')
    }
  })

  it('a timer goes on after leaving cooking mode: shown on every screen, rings there, kept on reload (2026-12-22)', async () => {
    vi.useFakeTimers()
    const vibrate = vi.fn()
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true })
    try {
      open()
      const card = await vi.waitFor(() => screen.getByRole('article', { name: 'Chicken soup' }))
      fireEvent.click(within(card).getByRole('button', { name: 'Cooking mode' }))
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Start a 20 min timer' }))
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Close/ }))
      expect(screen.queryByRole('dialog')).toBeNull()
      act(() => vi.advanceTimersByTime(60_000))
      fireEvent.click(screen.getByRole('link', { name: 'List' }))
      const bar = await vi.waitFor(() => screen.getByRole('region', { name: 'Timers' }))
      expect(bar).toHaveTextContent('19:00')
      expect(bar).toHaveTextContent('Chicken soup · 20 min, step 3')
      expect(JSON.parse(localStorage.getItem('cache:cookTimers')!).timers).toHaveLength(1)
      // What the app scrolls to stops under the bar.
      expect(document.documentElement.style.scrollPaddingTop).toBe('0px')
      act(() => vi.advanceTimersByTime(19 * 60_000 + 500))
      expect(bar).toHaveTextContent('Time’s up')
      expect(vibrate).toHaveBeenCalledTimes(1)
      expect(screen.getAllByRole('alert').map((a) => a.textContent)).toContain('The 20 min timer for step 3 is done.')
      fireEvent.click(within(bar).getByRole('button', { name: 'Remove the 20 min timer, step 3' }))
      expect(document.documentElement.style.scrollPaddingTop).toBe('')
      expect(screen.queryByRole('region', { name: 'Timers' })).toBeNull()
      expect(localStorage.getItem('cache:cookTimers')).toBeNull()
    } finally {
      vi.useRealTimers()
      Reflect.deleteProperty(navigator, 'vibrate')
    }
  })

  it('what the app scrolls to stops under the timer bar, also when only its height changes', async () => {
    let resized = () => {}
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) { resized = callback }
      observe() {}
      disconnect() {}
    })
    let height = 45
    const measured = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => height)
    try {
      open()
      const card = await screen.findByRole('article', { name: 'Chicken soup' })
      fireEvent.click(within(card).getByRole('button', { name: 'Cooking mode' }))
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Start a 20 min timer' }))
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Close/ }))
      const page = document.documentElement
      expect(page.style.scrollPaddingTop).toBe('45px')
      height = 80
      resized()
      expect(page.style.scrollPaddingTop).toBe('80px')
      fireEvent.click(screen.getByRole('button', { name: 'Remove the 20 min timer, step 3' }))
      expect(page.style.scrollPaddingTop).toBe('')
    } finally {
      measured.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  it('tapping a running timer opens its recipe again at that step, from any screen (2026-12-23)', async () => {
    open()
    const card = await screen.findByRole('article', { name: 'Chicken soup' })
    fireEvent.click(within(card).getByRole('button', { name: 'Cooking mode' }))
    fireEvent.click(within(screen.getByRole('dialog')).getAllByRole('checkbox')[0])
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Start a 20 min timer' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Close/ }))
    fireEvent.click(screen.getByRole('link', { name: 'List' }))
    const scrolled: string[] = []
    Element.prototype.scrollIntoView = function () { scrolled.push(this.id) }
    try {
      const back = await screen.findByRole('button', { name: /Chicken soup.*step 3.*Open the recipe/s })
      fireEvent.click(back)
      const dialog = await screen.findByRole('dialog', { name: 'Cooking mode: Chicken soup' })
      expect(within(dialog).getAllByRole('checkbox')[0]).toBeChecked()
      await waitFor(() => expect(scrolled).toContain('cook-step-2'))
      fireEvent.click(within(dialog).getByRole('button', { name: /^Close/ }))
      expect(screen.queryByRole('dialog')).toBeNull()
      await waitFor(() => expect(back).toHaveFocus())
      fireEvent.click(screen.getByRole('button', { name: 'Remove the 20 min timer, step 3' }))
    } finally {
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
    }
  })

  it('timers kept on the phone: one still running goes on, one that rang still shows, one long over is forgotten', async () => {
    const now = Date.now()
    const timer = (id: number, endsAt: number | null, left = 60) => ({ id, recipe: 'Stew', step: 0, label: '1 h', left, endsAt })
    localStorage.setItem('cache:cookTimers', JSON.stringify({ at: now - 60_000, timers: [timer(1, now + 90_000), timer(2, now - 2 * 3600_000), timer(3, null), timer(4, null, 0)] }))
    vi.resetModules()
    const store = await import('./state/cookTimers')
    const { renderHook } = await import('@testing-library/react')
    const { result } = renderHook(() => store.useCookTimers())
    expect(result.current.timers.map((x) => x.id)).toEqual([1, 3, 4])
    act(() => [1, 3, 4].forEach(store.removeTimer))
  })

  it('Escape or Done closes it; without the right to change the inventory there is no I made it; French', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    open('recipes')
    const card = await screen.findByRole('article', { name: 'Chicken soup' })
    const button = within(card).getByRole('button', { name: 'Mode cuisine' })
    fireEvent.click(button)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(button).toHaveFocus()

    fireEvent.click(button)
    const dialog = screen.getByRole('dialog', { name: /^Mode cuisine\s:\sChicken soup$/ })
    expect(within(dialog).getByRole('heading', { name: 'Ingrédients pour 2 portions' })).toBeInTheDocument()
    expect(within(dialog).getByRole('heading', { name: 'Étapes' })).toBeInTheDocument()
    expect(within(dialog).queryByText(/écran reste allumé/)).not.toBeInTheDocument() // no Wake Lock here
    expect(within(dialog).getByRole('button', { name: 'Minuterie de 20 min' })).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: 'J’ai cuisiné' })).not.toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Terminé' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('Android Back while cooking', () => {
  const overlay = () => (window.history.state as { overlay?: string } | null)?.overlay

  it('closes cooking mode only, with the real browser router and StrictMode', async () => {
    window.history.replaceState(null, '', '/')
    window.history.pushState(null, '', '/recipes')
    const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 'chicken', name: 'Chicken', location: 'fridge' }] })
    fake.state.recipeAnswers = [[recipe]]
    render(
      <StrictMode>
        <BrowserRouter>
          <Root services={fake.services} />
        </BrowserRouter>
      </StrictMode>,
    )
    const card = await screen.findByRole('article', { name: 'Chicken soup' })
    const before = window.history.length
    fireEvent.click(within(card).getByRole('button', { name: 'Cooking mode' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(overlay()).toBeTruthy()
    expect(window.history.length).toBe(before + 1)

    act(() => window.history.back())
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(window.location.pathname).toBe('/recipes')
    expect(screen.getByRole('article', { name: 'Chicken soup' })).toBeInTheDocument()

    // Closed with the button: the entry goes too, so the next Back leaves the page at once.
    fireEvent.click(within(card).getByRole('button', { name: 'Cooking mode' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close cooking mode' }))
    await waitFor(() => expect(overlay()).toBeUndefined())
    expect(window.location.pathname).toBe('/recipes')
    act(() => window.history.back())
    await waitFor(() => expect(window.location.pathname).toBe('/'))
  })
})
