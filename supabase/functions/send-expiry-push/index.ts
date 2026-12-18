// send-expiry-push: see supabase/functions/_shared/push/handler.ts. Item names and push addresses are never logged.
import { handleExpiryPush } from '../_shared/push/handler.ts'
import { pushDeps } from './runtime.ts'

const d = pushDeps()
Deno.serve((req) => handleExpiryPush(req, d))
