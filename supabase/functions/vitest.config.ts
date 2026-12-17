import { defineConfig } from 'vitest/config'

// Unit tests for the Edge Function code that does not depend on Deno (supabase/functions/_shared)
// and for the AI eval scoring (ai/).
export default defineConfig({
  test: { include: ['supabase/functions/**/*.test.ts', 'ai/**/*.test.ts'] },
})
