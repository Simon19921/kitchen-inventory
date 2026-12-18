// read-recipe-link: see supabase/functions/_shared/recipes/link.ts. Links, recipes and inventory
// are never logged.
import { handleReadRecipeLink } from '../_shared/recipes/link.ts'
import { recipeDeps } from '../_shared/runtime.ts'

const d = recipeDeps()
Deno.serve((req) => handleReadRecipeLink(req, d))
