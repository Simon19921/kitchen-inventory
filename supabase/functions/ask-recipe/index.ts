// ask-recipe: see supabase/functions/_shared/recipes/ask.ts. Questions, recipes and answers are
// never logged.
import { handleAskRecipe } from '../_shared/recipes/ask.ts'
import { recipeDeps } from '../_shared/runtime.ts'

const d = recipeDeps()
Deno.serve((req) => handleAskRecipe(req, d))
