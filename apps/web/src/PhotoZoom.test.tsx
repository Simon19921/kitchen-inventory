import { StrictMode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import i18n from './i18n'
import { PhotoZoom } from './components/PhotoZoom'
import { boxRect, zoomOn } from './lib/zoom'

beforeEach(async () => {
  await act(() => i18n.changeLanguage('en'))
})

const close = (a: number, b: number) => expect(a).toBeCloseTo(b, 5)

describe('zooming on the item a question is about', () => {
  it('shows the item with as much again around it, in a 16:10 view, with the item outlined', () => {
    // A 1000 × 750 photo; the item fills x 300–400, y 400–500 (in 0–1000 units).
    const { crop, food } = zoomOn([400, 300, 500, 400], 1000, 750)
    close((crop.width * 1000) / (crop.height * 750), 16 / 10)
    // The item is entirely inside the view, centred.
    expect(food.left).toBeGreaterThan(0)
    expect(food.top).toBeGreaterThan(0)
    close(food.left + food.width / 2, 0.5)
    close(food.top + food.height / 2, 0.5)
  })

  it('stays inside the photo near its edges, and never zooms in more than 30% of its width', () => {
    const { crop, food } = zoomOn([0, 0, 20, 20], 1000, 750)
    expect(crop.left).toBe(0)
    expect(crop.top).toBe(0)
    close(crop.width, 0.3)
    expect(food.left).toBe(0)
  })

  it('a huge item shows (nearly) the whole photo', () => {
    const { crop } = zoomOn([0, 0, 1000, 1000], 1000, 750)
    expect(crop.width).toBeLessThanOrEqual(1)
    expect(crop.height).toBeLessThanOrEqual(1)
    close(Math.max(crop.width, crop.height), 1)
  })

  it('outlines the item on the whole photo', () => {
    const r = boxRect([100, 200, 300, 600])
    close(r.left, 0.2)
    close(r.top, 0.1)
    close(r.width, 0.4)
    close(r.height, 0.2)
  })
})

describe('the photo behind a question', () => {
  function loaded(img: HTMLImageElement) {
    Object.defineProperty(img, 'naturalWidth', { value: 1280 })
    Object.defineProperty(img, 'naturalHeight', { value: 960 })
    fireEvent.load(img)
  }

  it('zooms on the item once the photo is loaded and outlines it', () => {
    const { container } = render(<PhotoZoom src="blob:photo" box={[550, 300, 750, 600]} name="Container" caption="What is in the blue container?" />)
    const button = screen.getByRole('button', { name: 'Enlarge the photo of Container' })
    const img = button.querySelector('img')!
    expect(container.querySelector('.border-accent')).toBeNull()
    loaded(img)
    expect(img.style.width).not.toBe('')
    expect(container.querySelector('.border-accent')).not.toBeNull()
  })

  it('opens the whole photo full screen, and closes with the button or Escape', () => {
    render(<PhotoZoom src="blob:photo" box={[550, 300, 750, 600]} name="Container" caption="What is in the blue container?" />)
    const button = screen.getByRole('button', { name: 'Enlarge the photo of Container' })
    fireEvent.click(button)
    const dialog = screen.getByRole('dialog', { name: 'Photo of Container' })
    expect(dialog).toHaveTextContent('What is in the blue container?')
    expect(dialog).toHaveTextContent('Outlined: the item the question is about.')
    const closeButton = screen.getByRole('button', { name: 'Close the photo' })
    expect(closeButton).toHaveFocus()
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(button).toHaveFocus()

    fireEvent.click(button)
    fireEvent.click(screen.getByRole('button', { name: 'Close the photo' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('Back closes only the photo; the button leaves no history entry behind', async () => {
    render(
      <StrictMode>
        <PhotoZoom src="blob:photo" name="Container" />
      </StrictMode>,
    )
    const open = () => fireEvent.click(screen.getByRole('button', { name: 'Enlarge the photo of Container' }))
    const overlay = () => (window.history.state as { overlay?: string } | null)?.overlay
    // Let what earlier tests queued on the history happen first.
    await new Promise((r) => setTimeout(r, 50))
    const under = overlay()
    open()
    expect(overlay()).not.toBe(under)
    // One Back is enough, even though StrictMode mounts twice.
    act(() => window.history.back())
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(overlay()).toBe(under)

    open()
    const back = vi.spyOn(window.history, 'back')
    fireEvent.click(screen.getByRole('button', { name: 'Close the photo' }))
    await waitFor(() => expect(overlay()).toBe(under))
    expect(back).toHaveBeenCalledTimes(1)
    back.mockRestore()
  })

  it('without a box, shows the whole photo and still opens it, without the outline hint', () => {
    const { container } = render(<PhotoZoom src="blob:photo" name="Container" caption="Is this soup?" />)
    loaded(screen.getByRole('button', { name: 'Enlarge the photo of Container' }).querySelector('img')!)
    expect(container.querySelector('.border-accent')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Enlarge the photo of Container' }))
    expect(screen.getByRole('dialog')).not.toHaveTextContent('Outlined')
  })

  it('reads in French', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    render(<PhotoZoom src="blob:photo" name="Contenant" />)
    fireEvent.click(screen.getByRole('button', { name: 'Agrandir la photo (Contenant)' }))
    expect(screen.getByRole('button', { name: 'Fermer la photo' })).toBeInTheDocument()
  })
})
