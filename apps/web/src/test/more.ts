import { fireEvent, within } from '@testing-library/react'

/** Opens a recipe card's "More": a question, don't suggest again, edit and remove. */
export function openMore(card: HTMLElement) {
  const button = within(card).getByRole('button', { name: /^(More|Plus)$/ })
  if (button.getAttribute('aria-expanded') !== 'true') fireEvent.click(button)
}
