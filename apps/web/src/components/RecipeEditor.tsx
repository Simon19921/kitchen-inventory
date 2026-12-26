import { EditForm } from '../pages/SavedRecipeEditPage'
import type { Recipe, SavedRecipe } from '../services/types'
import { useBackToClose } from './useBackToClose'

/** The edit form inside the full-screen card. Back leaves the form, not the recipe. */
export function RecipeEditor({ current, draft, gone, onDone }: { current: SavedRecipe | null; draft?: Recipe; gone?: boolean; onDone: (saved?: SavedRecipe) => void }) {
  useBackToClose(() => onDone())
  return <EditForm current={current} draft={draft} gone={gone} onDone={onDone} />
}
