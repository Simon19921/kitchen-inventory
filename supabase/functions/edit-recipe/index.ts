// edit-recipe: see supabase/functions/_shared/recipes/edit.ts. Requests, recipes and answers are
// never logged.
import { handleEditRecipe } from '../_shared/recipes/edit.ts'
import { recipeDeps } from '../_shared/runtime.ts'

const d = recipeDeps()
Deno.serve((req) => handleEditRecipe(req, d))
