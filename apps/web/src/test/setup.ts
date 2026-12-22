import { afterEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import '../i18n'
import { clearMemory } from '../lib/memory'

afterEach(() => {
  cleanup()
  clearMemory()
})
