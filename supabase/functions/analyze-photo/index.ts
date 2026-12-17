// analyze-photo: see supabase/functions/_shared/handlers.ts. Photos and text are never stored or logged.
import { handleAnalyzePhoto } from '../_shared/handlers.ts'
import { deps } from '../_shared/runtime.ts'

const d = deps()
Deno.serve((req) => handleAnalyzePhoto(req, d))
