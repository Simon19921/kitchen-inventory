import { EditForm } from '../pages/SavedRecipeEditPage'
import type { Recipe, SavedRecipe } from '../services/types'
import { useBackToClose } from './useBackToClose'

/** The edit form inside the full-screen card. Back leaves the form, not the recipe. */
export function RecipeEditor({ current, draft, onDone }: { current: SavedRecipe | null; draft?: Recipe; onDone: (saved?: SavedRecipe) => void }) {
  useBackToClose(() => onDone())
  return <EditForm current={current} draft={draft} onDone={onDone} />
}
