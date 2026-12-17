import { execSync } from 'node:child_process'
import { defineConfig } from 'vitest/config'

// Reads URL and keys of the LOCAL Supabase stack (`npx supabase start`) unless they are
// already in the environment. These are the CLI's fixed local development keys, never
// production secrets.
function localEnv(): Record<string, string> {
  if (process.env.SUPABASE_URL && process.env.SUPABASE_PUBLISHABLE_KEY && process.env.SUPABASE_SECRET_KEY) return {}
  const status = JSON.parse(execSync('npx supabase status -o json', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))
  return {
    SUPABASE_URL: status.API_URL,
    SUPABASE_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY,
    SUPABASE_SECRET_KEY: status.SECRET_KEY,
  }
}

export default defineConfig({
  test: {
    include: ['supabase/tests/**/*.test.ts'],
    env: localEnv(),
    testTimeout: 20_000,
    fileParallelism: false,
  },
})
