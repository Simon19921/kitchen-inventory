// check-item: see supabase/functions/_shared/handlers.ts. Names are never stored or logged here.
import { handleCheckItem } from '../_shared/handlers.ts'
import { deps } from '../_shared/runtime.ts'

const d = deps()
Deno.serve((req) => handleCheckItem(req, d))
