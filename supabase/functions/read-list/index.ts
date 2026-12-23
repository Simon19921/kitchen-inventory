// read-list: see supabase/functions/_shared/handlers.ts. Photos of a list are never stored or logged.
import { handleReadList } from '../_shared/handlers.ts'
import { deps } from '../_shared/runtime.ts'

const d = deps()
Deno.serve((req) => handleReadList(req, d))
