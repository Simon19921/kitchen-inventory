import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { SUPPORTED_LANGUAGES } from '../i18n'
import { preloadPages } from '../lib/lazyPage'
import { useMyHousehold } from '../state/household'
import { useInventory } from '../state/inventory'

/**
 * Once the food is on screen and the phone has a quiet moment, fetches the other screens and the
 * other language. Shows nothing.
 */
export function LoadTheRest() {
  const { i18n } = useTranslation()
  const { household } = useMyHousehold()
  const shown = useInventory().items !== null

  // Food names are written in the household's language, which may not be the person's: at once.
  useEffect(() => {
    void i18n.loadLanguages(household.language)
  }, [i18n, household.language])

  useEffect(() => {
    const load = () => {
      void preloadPages()
      void i18n.loadLanguages([...SUPPORTED_LANGUAGES])
    }
    let idle: number | undefined
    // Without food to show (no answer yet), don't wait for ever.
    const timer = setTimeout(
      () => {
        if ('requestIdleCallback' in window) idle = window.requestIdleCallback(load, { timeout: 2000 })
        else load()
      },
      shown ? 200 : 5000,
    )
    return () => {
      clearTimeout(timer)
      if (idle !== undefined) window.cancelIdleCallback(idle)
    }
  }, [i18n, shown])

  return null
}
