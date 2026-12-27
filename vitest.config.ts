import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // Playwright e2e specs live in e2e/ and run with `npm run test:e2e`.
    include: ['tests/**/*.test.ts'],
    // The suite creates ~70 auth users per run against the hosted Supabase
    // project; parallel files burst past the auth rate limit and fail files
    // with "Request rate limit reached". Sequential files stay reliable.
    fileParallelism: false,
    // Hooks create many auth users over the network; helpers retry auth calls
    // on rate-limit errors with backoff, so hooks/tests need headroom.
    hookTimeout: 120_000,
    testTimeout: 60_000,
  },
})