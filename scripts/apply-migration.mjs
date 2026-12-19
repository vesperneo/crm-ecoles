/* Temporary migration applier — delete after use. */
import fs from 'node:fs'
import { config } from 'dotenv'

config({ path: '.env.test' })

const supabaseUrl = process.env.SUPABASE_URL
const token = process.env.SUPABASE_ACCESS_TOKEN
const file = process.argv[2]

if (!supabaseUrl || !token) {
  throw new Error('SUPABASE_URL and SUPABASE_ACCESS_TOKEN are required')
}
if (!file) throw new Error('Usage: node apply-migration.mjs <migration.sql>')

const projectRef = new URL(supabaseUrl).hostname.split('.')[0]
const query = fs.readFileSync(file, 'utf8')

fetch(
  `https://api.supabase.com/v1/projects/${projectRef}/database/query`,
  {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query }),
  },
)
  .then(async (response) => {
    const text = await response.text()
    if (!response.ok) {
      console.error(`HTTP ${response.status}: ${text}`)
      process.exit(1)
    }
    console.log(`Applied ${file}: ${text.slice(0, 300)}`)
  })
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })