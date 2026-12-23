import { afterEach, beforeAll } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import i18n, { i18nReady, SUPPORTED_LANGUAGES } from '../i18n'
import { clearMemory } from '../lib/memory'

// GitHub's computers are slower: a screen has more than a second to show.
configure({ asyncUtilTimeout: 4000 })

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
