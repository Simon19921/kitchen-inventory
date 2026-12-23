import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Adapted } from '../components/WhichFood'
import { useServices } from '../services/ServicesContext'
import { ServiceError, type Recipe, type ServiceErrorCode } from '../services/types'
import { useMyHousehold } from '../state/household'
import { aiLanguage } from './aiLanguage'

/** The AI can't be reached or has nothing left for today (not a refusal of the change). */
const AI_DOWN: ServiceErrorCode[] = ['network', 'household_limit', 'rate_limited', 'ai_busy', 'ai_unavailable', 'ai_bad_output']

/** Asks the AI to change the recipe on a card, this time (WhichFood and the substitutes). */
export function useAdapt({ recipe, onBusy, onAdapt }: { recipe: Recipe; onBusy: (busy: boolean) => void; onAdapt: (a: Adapted) => void }) {
  const { t, i18n } = useTranslation()
  const { recipes } = useServices()
  const { household } = useMyHousehold()
  /** The food asked for while the answer is on its way. */
  const [busy, setBusy] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  /** True when the recipe was changed. `without` changes it on the phone when the AI is down. */
  async function change(food: string, request: string, without?: () => Adapted): Promise<boolean> {
    if (busy) return false
    setBusy(food)
    onBusy(true)
    setProblem(null)
    try {
      const a = await recipes.changeWithAi(household.id, recipe, request, aiLanguage(i18n.resolvedLanguage))
      if (!a.recipe) {
        setProblem(a.reason ?? t('changeRecipe.notDone'))
        return false
      }
      // What the edit doesn't carry stays the recipe's own: its source, its note, where it was copied from.
      onAdapt({ food, recipe: { ...recipe, ...a.recipe, source: recipe.source }, changes: a.changes })
      return true
    } catch (err) {
      const code = err instanceof ServiceError ? err.code : 'unknown'
      if (without && AI_DOWN.includes(code as ServiceErrorCode)) {
        onAdapt(without())
        return true
      }
      setProblem(t(code === 'household_limit' ? 'recipes.limit' : code === 'network' ? 'whichFood.offline' : AI_DOWN.includes(code as ServiceErrorCode) ? 'whichFood.later' : `errors.${code}`))
      return false
    } finally {
      setBusy(null)
      onBusy(false)
    }
  }

  return { busy, problem, setProblem, change }
}
