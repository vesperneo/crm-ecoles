import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // The suite creates ~70 auth users per run against the hosted Supabase
    // project; parallel files burst past the auth rate limit and fail files
    // with "Request rate limit reached". Sequential files stay reliable.
    fileParallelism: false,
    // Hooks create many auth users over the network; the 10s default is too
    // tight for the heavier setups (students, bulletins).
    hookTimeout: 60_000,
    testTimeout: 15_000,
  },
})