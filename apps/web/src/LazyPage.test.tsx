import { act, render, screen } from '@testing-library/react'
import type { ComponentType } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ErrorBoundary } from './components/ErrorBoundary'
import * as errorLog from './lib/errorLog'
import { lazyPage, preloadPages, setPageReload } from './lib/lazyPage'
import i18n from './i18n'

const Recipes = () => <p>The recipes</p>

/** A screen whose file arrives (or fails) when the test says so. */
function later() {
  let arrive!: () => void
  let fail!: () => void
  const load = vi.fn(
    () =>
      new Promise<typeof Recipes>((resolve, reject) => {
        arrive = () => resolve(Recipes)
        fail = () => reject(new TypeError('Failed to fetch dynamically imported module'))
      }),
  )
  return { load, arrive: () => act(async () => arrive()), fail: () => act(async () => fail()) }
}

const open = (Page: ComponentType) =>
  render(
    <ErrorBoundary>
      <Page />
    </ErrorBoundary>,
  )

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  sessionStorage.clear()
  setPageReload(() => window.location.reload())
})

describe('a screen loaded on demand', () => {
  it('renders at once when its file is already here', async () => {
    const Page = lazyPage(async () => Recipes)
    await preloadPages()
    open(Page)
    expect(screen.getByText('The recipes')).toBeInTheDocument()
  })

  it('shows a spinner if it takes a moment, then the screen', async () => {
    await act(() => i18n.changeLanguage('en'))
    vi.useFakeTimers()
    const file = later()
    open(lazyPage(file.load))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    act(() => vi.advanceTimersByTime(150))
    expect(screen.getByRole('status')).toHaveTextContent('Loading')
    await file.arrive()
    expect(screen.getByText('The recipes')).toBeInTheDocument()
  })

  it('reloads the app once when the file fails, then shows the error screen, not as a crash', async () => {
    await act(() => i18n.changeLanguage('en'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const report = vi.spyOn(errorLog, 'reportCrash')
    const reload = vi.fn()
    setPageReload(reload)
    const file = later()
    const Page = lazyPage(file.load)

    const first = open(Page)
    await file.fail()
    expect(reload).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    first.unmount()

    // After the reload it fails again.
    open(Page)
    await file.fail()
    expect(reload).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong')
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument()
    expect(report).not.toHaveBeenCalled()
  })

  it('offline without the service worker: says there is no connection instead of reloading', async () => {
    await act(() => i18n.changeLanguage('en'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const reload = vi.fn()
    setPageReload(reload)
    const file = later()
    open(lazyPage(file.load))
    await file.fail()
    expect(reload).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('No connection')
  })
})
