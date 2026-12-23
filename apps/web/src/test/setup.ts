import { afterEach, beforeAll } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { cleanup, configure, getConfig } from '@testing-library/react'
import i18n, { i18nReady, SUPPORTED_LANGUAGES } from '../i18n'
import { clearMemory } from '../lib/memory'

// GitHub's computers are slower: a screen has more than a second to show.
configure({ asyncUtilTimeout: 4000 })

// What a screen does just after it is drawn (the focus, scrolling) is a second step, that React queues with
// setImmediate. The library waits for it with a timer, which can come first on a busy computer: a test then
// looks too early. Waiting in the same queue, the step is always done before the test goes on.
const { setImmediate: nextTurn } = globalThis as unknown as { setImmediate: (done: () => void) => void }
const waited = getConfig().asyncWrapper
configure({
  asyncWrapper: (wait) =>
    waited(async () => {
      const result = await wait()
      for (let turn = 0; turn < 2; turn++) await new Promise<void>((done) => nextTurn(done))
      return result
    }),
})

// Both languages are here before any test (the app loads the second one later).
await i18nReady
await i18n.loadLanguages([...SUPPORTED_LANGUAGES])

// Every screen is loaded, so tests find it at once. Imported here, after a test file's mocks.
beforeAll(async () => {
  await import('../App')
  const { preloadPages } = await import('../lib/lazyPage')
  await preloadPages()
})

afterEach(() => {
  cleanup()
  clearMemory()
})
