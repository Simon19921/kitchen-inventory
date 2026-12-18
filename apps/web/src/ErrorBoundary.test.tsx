import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ErrorBoundary } from './components/ErrorBoundary'
import './i18n'

function Boom(): never {
  throw new Error('boom')
}

describe('a screen that crashes', () => {
  it('shows a message with Reload and Home instead of a blank page; another screen clears it', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { rerender } = render(
      <ErrorBoundary resetKey="/prices">
        <Boom />
      </ErrorBoundary>,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong')
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/')

    rerender(
      <ErrorBoundary resetKey="/list">
        <p>The list</p>
      </ErrorBoundary>,
    )
    expect(screen.getByText('The list')).toBeInTheDocument()
    vi.restoreAllMocks()
  })
})
