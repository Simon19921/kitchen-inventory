// parse-text-update: see supabase/functions/_shared/handlers.ts. Photos and text are never stored or logged.
import { handleParseText } from '../_shared/handlers.ts'
import { deps } from '../_shared/runtime.ts'

const d = deps()
Deno.serve((req) => handleParseText(req, d))
