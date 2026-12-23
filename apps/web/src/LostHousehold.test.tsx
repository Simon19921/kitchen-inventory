import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { ServiceError } from './services/types'
import { createFakeServices } from './test/fakeServices'
import { renderApp } from './test/render'

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})

const chalet = { id: 'h3', name: 'Le chalet', dietaryPreference: null, language: 'fr-CA' as const }
const inTwo = () => {
  const fake = createFakeServices({ signedIn: true, household: true, otherMembers: [{ userId: 'u2', displayName: 'Alex', role: 'member' }] })
  fake.state.others = [{ household: chalet, members: [{ userId: 'u1', displayName: 'Me', role: 'member' }] }]
  return fake
}
const names = (fake: ReturnType<typeof createFakeServices>) => [fake.state.mine, ...fake.state.others].map((h) => h?.household.name)

describe('the connection drops after the server saved', () => {
  it('joining the first household: opens it, at once or on the next try', async () => {
    for (const down of [false, true]) {
      localStorage.clear()
      localStorage.setItem('pendingInvite', 'ABCDEFGH')
      const fake = createFakeServices({ signedIn: true })
      const { unmount } = renderApp(fake.services, '/')
      const join = await screen.findByRole('button', { name: 'Join household' })
      fireEvent.change(screen.getByRole('textbox', { name: /Your name/ }), { target: { value: 'Sam' } })
      fake.state.lostAnswers = 1
      fake.state.failHouseholdLoad = down
      // A code is used once.
      const real = fake.services.households.join
      let used = false
      fake.services.households.join = async (code) => {
        if (used) throw new ServiceError('invalid_invite')
        used = true
        return real(code)
      }
      fireEvent.click(join)
      if (down) {
        await screen.findByRole('alert')
        fake.state.failHouseholdLoad = false
        fireEvent.click(screen.getByRole('button', { name: 'Join household' }))
      }
      expect(await screen.findByRole('heading', { name: /Welcome/ })).toBeInTheDocument()
      expect(localStorage.getItem('pendingInvite')).toBeNull()
      unmount()
    }
  })

  it('starting another household: one is made, and the next try opens it', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    renderApp(fake.services, '/more/household')
    fireEvent.change(await screen.findByRole('textbox', { name: 'Name of the new household' }), { target: { value: 'Chalet' } })
    fake.state.lostAnswers = 1
    fake.state.failHouseholdLoad = true
    fireEvent.click(screen.getByRole('button', { name: 'Start this household' }))
    await screen.findByRole('alert')
    // Again with the connection still down: nothing is sent.
    fireEvent.click(screen.getByRole('button', { name: 'Start this household' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Start this household' })).toBeEnabled())
    fake.state.failHouseholdLoad = false
    fireEvent.click(screen.getByRole('button', { name: 'Start this household' }))
    expect(await screen.findByRole('heading', { name: 'Chalet' })).toBeInTheDocument()
    expect(names(fake)).toEqual(['Chez nous', 'Chalet'])
  })

  it('a household made but not opened keeps its name in the field, and the next try opens it', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    renderApp(fake.services, '/more/household')
    fireEvent.change(await screen.findByRole('textbox', { name: 'Name of the new household' }), { target: { value: 'Chalet' } })
    fake.state.failHouseholdLoad = true
    fireEvent.click(screen.getByRole('button', { name: 'Start this household' }))
    await screen.findByRole('alert')
    expect(screen.getByRole('textbox', { name: 'Name of the new household' })).toHaveValue('Chalet')
    fake.state.failHouseholdLoad = false
    fireEvent.click(screen.getByRole('button', { name: 'Start this household' }))
    expect(await screen.findByRole('heading', { name: 'Chalet' })).toBeInTheDocument()
    expect(names(fake)).toEqual(['Chez nous', 'Chalet'])
  })

  it('a try that never arrived is sent again', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    const real = fake.services.households.create
    let fails = true
    fake.services.households.create = async (name, code) => {
      if (!fails) return real(name, code)
      fails = false
      throw new ServiceError('network')
    }
    renderApp(fake.services, '/more/household')
    fireEvent.change(await screen.findByRole('textbox', { name: 'Name of the new household' }), { target: { value: 'Chalet' } })
    fireEvent.click(screen.getByRole('button', { name: 'Start this household' }))
    await screen.findByRole('alert')
    fireEvent.click(screen.getByRole('button', { name: 'Start this household' }))
    expect(await screen.findByRole('heading', { name: 'Chalet' })).toBeInTheDocument()
    expect(names(fake)).toEqual(['Chez nous', 'Chalet'])
  })

  it('leaving a household: it is gone from the screen', async () => {
    const fake = inTwo()
    renderApp(fake.services, '/more/household')
    fireEvent.click(await screen.findByRole('button', { name: 'Leave household' }))
    fake.state.lostAnswers = 1
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Leave' }))
    expect(await screen.findByRole('heading', { name: 'Le chalet' })).toBeInTheDocument()
    expect(screen.queryByText('Alex')).not.toBeInTheDocument()
  })

  it('deleting everything: it is gone from the screen', async () => {
    const fake = inTwo()
    renderApp(fake.services, '/more/privacy')
    fireEvent.change(await screen.findByRole('textbox', { name: /Chez nous/ }), { target: { value: 'Chez nous' } })
    fireEvent.click(screen.getByRole('button', { name: 'Delete everything' }))
    const dialog = screen.getByRole('alertdialog')
    fake.state.lostAnswers = 1
    fireEvent.click(within(dialog).getAllByRole('button').find((b) => b.textContent === 'Yes, delete everything')!)
    await waitFor(() => expect(screen.queryByRole('textbox', { name: /Chez nous/ })).not.toBeInTheDocument())
  })

  it('a new invitation: the old code, already dead, leaves the screen', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.invite = { code: 'DEADC0DE', expiresAt: new Date(Date.now() + 3600e3) }
    renderApp(fake.services, '/more/household')
    await screen.findByText('DEAD-C0DE')
    fake.state.lostAnswers = 1
    fireEvent.click(screen.getByRole('button', { name: 'Replace with a new invite' }))
    expect(await screen.findByText('NEWC-2345')).toBeInTheDocument()
    expect(screen.queryByText('DEAD-C0DE')).not.toBeInTheDocument()
  })
})

describe('what this phone shows of the household', () => {
  it('a profile that could not be read keeps the one this phone knows', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.profile = { ...fake.state.profile, units: 'imperial' }
    const { unmount } = renderApp(fake.services, '/more')
    await screen.findByRole('link', { name: /Imperial/ })
    unmount()
    fake.services.profiles.getMine = async () => {
      throw new ServiceError('network')
    }
    renderApp(fake.services, '/more')
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50))
    })
    expect(screen.getByRole('link', { name: /Imperial/ })).toBeInTheDocument()
    expect(Object.entries(localStorage).find(([k]) => k.includes('household:u1'))?.[1]).toContain('"units":"imperial"')
  })

  it('a rename answered after another household was opened does not bring the first one back', async () => {
    const fake = inTwo()
    const real = fake.services.households.update
    let answer = () => {}
    fake.services.households.update = async (...args) => {
      await new Promise<void>((r) => (answer = r))
      return real(...args)
    }
    renderApp(fake.services, '/more/household')
    fireEvent.click(await screen.findByRole('button', { name: 'Rename' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Household name' }), { target: { value: 'Maison' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save the name' }))
    fireEvent.click(screen.getByRole('button', { name: 'Open Le chalet' }))
    await screen.findByRole('button', { name: /Open Chez nous/ })
    await act(async () => answer())
    await waitFor(() => expect(names(fake)[0]).toBe('Maison'))
    expect(screen.getByRole('heading', { name: 'Le chalet' })).toBeInTheDocument()
    expect(screen.queryByText('Alex')).not.toBeInTheDocument()
  })

  it('a chain ticked on another phone meanwhile shows as ticked', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    const iga = fake.state.stores.at(-1)!
    fake.state.stores = fake.state.stores.slice(0, -1)
    renderApp(fake.services, '/more/stores')
    const box = await screen.findByRole('checkbox', { name: /^IGA/ })
    expect(box).not.toBeChecked()
    fake.state.stores = [...fake.state.stores, iga]
    fake.services.stores.add = async () => {
      throw new ServiceError('store_exists')
    }
    fireEvent.click(box)
    await waitFor(() => expect(screen.getByRole('checkbox', { name: /^IGA/ })).toBeChecked())
  })
})
