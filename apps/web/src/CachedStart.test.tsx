import { act, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import i18n from './i18n'
import { createFakeServices } from './test/fakeServices'
import { renderApp } from './test/render'

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})

/** Opens the app once, so this phone has its household in the cache. */
async function visit() {
  const fake = createFakeServices({ signedIn: true, household: true })
  const view = renderApp(fake.services)
  await screen.findByRole('heading', { name: /Welcome/ })
  view.unmount()
  return fake
}

describe('opening the app again', () => {
  it('shows the household from the cache while the server is asked', async () => {
    const { services } = await visit()
    services.households.getMine = () => new Promise(() => {})
    services.auth.remembered = () => ({ userId: 'u1', email: 'sasha@example.com', anonymous: false })
    services.auth.getSession = () => new Promise(() => {})
    renderApp(services)
    expect(screen.getByRole('heading', { name: /Welcome/ })).toBeInTheDocument()
  })

  it('goes to the setup screen when the server says the household is no longer theirs', async () => {
    const { services } = await visit()
    services.households.getMine = async () => null
    renderApp(services)
    expect(await screen.findByLabelText('Invitation code')).toBeInTheDocument()
    expect(Object.keys(localStorage).filter((k) => k.startsWith('cache:household:'))).toEqual([])
  })

  it('a settings field follows the server when its answer differs from the phone\'s copy', async () => {
    const { services } = await visit()
    const mine = (await services.households.getMine())!
    let answer: (m: typeof mine) => void = () => undefined
    services.households.getMine = () => new Promise((resolve) => (answer = resolve))
    renderApp(services, '/more/food')
    const field = await screen.findByLabelText('Dietary preference')
    expect(field).toHaveValue(mine.household.dietaryPreference ?? '')
    await act(async () => answer({ ...mine, household: { ...mine.household, dietaryPreference: 'no nuts' } }))
    expect(field).toHaveValue('no nuts')
  })
})
