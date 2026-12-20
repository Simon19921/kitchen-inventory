// read-flyer: see supabase/functions/_shared/handlers.ts. Flyer pages are never stored or logged.
import { handleReadFlyer } from '../_shared/handlers.ts'
import { deps } from '../_shared/runtime.ts'

const d = deps()
Deno.serve((req) => handleReadFlyer(req, d))
