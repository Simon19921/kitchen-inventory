// suggest-recipes: see supabase/functions/_shared/recipes/handler.ts. Sentences, recipes and
// inventory are never logged.
import { handleSuggestRecipes } from '../_shared/recipes/handler.ts'
import { recipeDeps } from '../_shared/runtime.ts'

const d = recipeDeps()
Deno.serve((req) => handleSuggestRecipes(req, d))
