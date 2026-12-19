import { describe, expect, it } from 'vitest'
import { AWAY_MS, createUpdater, FRESH_MS, isMainScreen, pageBusy } from './lib/appUpdate'

function setup(path = '/', busy = () => false) {
  let t = 1_000_000
  const log: string[] = []
  const u = createUpdater({ apply: () => log.push('apply'), check: () => log.push('check'), path, now: () => t, busy })
  return { u, log, wait: (ms: number) => (t += ms) }
}

describe('updating the open app', () => {
  it('main screens are Home, Inventory, Recipes, List and More', () => {
    expect(['/', '/inventory', '/recipes/', '/list', '/more'].every(isMainScreen)).toBe(true)
    expect(['/scan', '/inventory/abc', '/recipes/week', '/prices', '/more/alerts'].some(isMainScreen)).toBe(false)
  })

  it('a version found right after opening, on a main screen, is applied at once (as before)', () => {
    const { u, log, wait } = setup('/')
    wait(3000)
    u.ready()
    expect(log).toEqual(['apply'])
  })

  it('later, it waits for the next main screen, and is applied once', () => {
    const { u, log, wait } = setup('/inventory')
    wait(FRESH_MS + 1)
    u.ready()
    expect(log).toEqual([])
    u.route('/inventory/abc') // editing an item: not now
    expect(log).toEqual([])
    u.route('/inventory')
    expect(log).toEqual(['apply'])
    u.route('/list')
    expect(log).toEqual(['apply'])
  })

  it('never interrupts a scan or a form opened at the start', () => {
    const { u, log } = setup('/scan')
    u.ready()
    expect(log).toEqual([])
  })

  it('coming back after a while looks for a new version and applies it on a main screen', () => {
    const { u, log, wait } = setup('/recipes')
    wait(FRESH_MS + 1)
    u.hidden()
    wait(AWAY_MS)
    u.visible()
    expect(log).toEqual(['check'])
    wait(2000)
    u.ready() // the answer to that check
    expect(log).toEqual(['check', 'apply'])
  })

  it('a short trip away does not reload the screen; checks are at most once a minute', () => {
    const { u, log, wait } = setup('/list')
    wait(FRESH_MS + 1)
    u.ready()
    u.hidden()
    wait(10_000)
    u.visible()
    u.hidden()
    wait(10_000)
    u.visible()
    expect(log).toEqual(['check'])
  })

  it('cooking mode holds the update until it closes and the person moves on', () => {
    const { u, log, wait } = setup('/recipes')
    const release = u.hold()
    wait(FRESH_MS + 1)
    u.hidden()
    wait(AWAY_MS)
    u.visible()
    u.ready()
    u.route('/list')
    expect(log).toEqual(['check'])
    release()
    release()
    u.route('/recipes')
    expect(log).toEqual(['check', 'apply'])
  })

  it('coming back with something typed or a confirmation open waits for the next screen change', () => {
    let typing = true
    const { u, log, wait } = setup('/list', () => typing)
    wait(FRESH_MS + 1)
    u.ready()
    u.hidden()
    wait(AWAY_MS)
    u.visible()
    expect(log).toEqual(['check'])
    typing = false
    u.route('/inventory')
    expect(log).toEqual(['check', 'apply'])
  })

  it('typed text and open confirmations count as busy; empty fields and checkboxes do not', () => {
    document.body.innerHTML = '<input type="text" value=""><input type="checkbox" checked><input type="number" value="4">'
    expect(pageBusy()).toBe(false)
    document.body.innerHTML = '<textarea>milk</textarea>'
    expect(pageBusy()).toBe(true)
    document.body.innerHTML = '<div role="alertdialog"></div>'
    expect(pageBusy()).toBe(true)
    document.body.innerHTML = ''
  })
})
