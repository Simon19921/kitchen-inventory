import type { Recipe, RecipeAnswer, RecipeRequest, RecipeService } from '../services/types'

type Language = Parameters<RecipeService['suggest']>[2]
type Running = { answer: Promise<RecipeAnswer>; arrived: Recipe[]; listeners: Set<(recipe: Recipe) => void> }

const running = new WeakMap<RecipeService, Map<string, Running>>()

/**
 * Asks for suggestions, or joins the same request when it is still under way: leaving the Recipes
 * tab and coming back before the last recipe must not use a second AI request. Asking for new
 * ideas (refresh) is always a new request.
 */
export function suggestOnce(
  service: RecipeService,
  householdId: string,
  request: RecipeRequest,
  language: Language,
  onRecipe: (recipe: Recipe) => void,
): Promise<RecipeAnswer> {
  if (request.refresh) return service.suggest(householdId, request, language, onRecipe)
  const all = running.get(service) ?? new Map<string, Running>()
  running.set(service, all)
  const key = JSON.stringify([householdId, language, request])
  let entry = all.get(key)
  if (entry) {
    entry.arrived.forEach(onRecipe)
    entry.listeners.add(onRecipe)
  } else {
    const arrived: Recipe[] = []
    const listeners = new Set([onRecipe])
    const answer = service
      .suggest(householdId, request, language, (recipe) => {
        arrived.push(recipe)
        listeners.forEach((tell) => tell(recipe))
      })
      .finally(() => all.delete(key))
    entry = { answer, arrived, listeners }
    all.set(key, entry)
  }
  return entry.answer
}
