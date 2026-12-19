import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // The suite creates ~70 auth users per run against the hosted Supabase
    // project; parallel files burst past the auth rate limit and fail files
    // with "Request rate limit reached". Sequential files stay reliable.
    fileParallelism: false,
  },
})