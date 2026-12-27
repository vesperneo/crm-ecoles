import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const globalsPath = path.join(root, 'app', 'globals.css')
const outDir = path.join(root, 'design-system', 'crm-ecoles')

function readBlock(source, pattern, label) {
  const match = source.match(pattern)
  if (!match) throw new Error(`Bloc introuvable dans app/globals.css : ${label}`)
  return match[1].replace(/\/\*[\s\S]*?\*\//g, '')
}

function parseDeclarations(block) {
  const tokens = {}
  for (const rawLine of block.split('\n')) {
    const line = rawLine.trim()
    const match = line.match(/^(--[a-z0-9-]+):\s*([^;]+);$/)
    if (match) tokens[match[1].slice(2)] = match[2]
  }
  return tokens
}

const css = fs.readFileSync(globalsPath, 'utf-8')
const lightBlock = readBlock(css, /^:root\s*\{([\s\S]*?)^\}/m, ':root')
const darkBlock = readBlock(
  css,
  /@media\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*:root\s*\{([\s\S]*?)\}\s*\}/,
  '@media (prefers-color-scheme: dark)',
)
const light = parseDeclarations(lightBlock)
const dark = parseDeclarations(darkBlock)

const fonts = {
  heading:
    '"Fira Code", "Noto Naskh Arabic", ui-monospace, SFMono-Regular, monospace',
  body: '"Fira Sans", "Noto Sans Arabic", ui-sans-serif, system-ui, sans-serif',
  mono: '"Fira Code", ui-monospace, SFMono-Regular, monospace',
  arabic: '"Noto Sans Arabic", "Fira Sans", sans-serif',
  arabicHeading: '"Noto Naskh Arabic", "Noto Sans Arabic", serif',
}

const color = {}
const space = {}
for (const [name, value] of Object.entries(light)) {
  if (name.startsWith('space-')) {
    space[name.slice('space-'.length)] = { $value: value, $type: 'dimension' }
  } else {
    color[name] = { $value: value, $type: 'color' }
  }
}

const darkColors = {}
for (const [name, value] of Object.entries(dark)) {
  if (!(name in color)) {
    throw new Error(`Token sombre sans équivalent clair : ${name}`)
  }
  darkColors[name] = { $value: value, $type: 'color' }
}

const fontTokens = Object.fromEntries(
  Object.entries(fonts).map(([name, value]) => [
    name,
    { $value: value, $type: 'fontFamily' },
  ]),
)

const tokens = {
  $schema: 'https://design-tokens.org/schema.json',
  $description:
    'Design tokens for CRM Ecoles. Synchronized from app/globals.css (runtime source of truth) for light and dark color schemes.',
  $source: 'app/globals.css',
  color,
  dark: darkColors,
  font: fontTokens,
  semantic: {
    color: Object.fromEntries(
      Object.keys(color).map((name) => [
        name,
        { $value: `{color.${name}}`, $type: 'color' },
      ]),
    ),
    dark: {
      color: Object.fromEntries(
        Object.keys(darkColors).map((name) => [
          name,
          { $value: `{dark.${name}}`, $type: 'color' },
        ]),
      ),
    },
    font: Object.fromEntries(
      Object.keys(fontTokens).map((name) => [
        name,
        { $value: `{font.${name}}`, $type: 'fontFamily' },
      ]),
    ),
    space: Object.fromEntries(
      Object.keys(space).map((name) => [
        name,
        { $value: `{space.${name}}`, $type: 'dimension' },
      ]),
    ),
  },
  space,
}

const cssLines = [
  '/* Design Tokens - synchronized from app/globals.css */',
  '/* Do not edit directly: run `npm run tokens:sync` after changing app/globals.css. */',
  '',
  '/* === LIGHT === */',
  ':root {',
  ...Object.entries(light).map(([name, value]) =>
    name.startsWith('space-')
      ? `  --${name}: ${value};`
      : `  --color-${name}: ${value};`,
  ),
  ...Object.entries(fonts).map(
    ([name, value]) =>
      `  --font-${name.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`)}: ${value};`,
  ),
  '}',
  '',
  '/* === DARK === */',
  '@media (prefers-color-scheme: dark) {',
  '  :root {',
  ...Object.entries(darkColors).map(
    ([name, token]) => `    --color-${name}: ${token.$value};`,
  ),
  '  }',
  '}',
  '',
]

fs.mkdirSync(outDir, { recursive: true })
fs.writeFileSync(
  path.join(outDir, 'tokens.json'),
  `${JSON.stringify(tokens, null, 2)}\n`,
  'utf-8',
)
fs.writeFileSync(
  path.join(outDir, 'tokens.css'),
  cssLines.join('\n'),
  'utf-8',
)

console.log(
  `Tokens synchronisés : ${Object.keys(color).length} couleurs claires, ` +
    `${Object.keys(darkColors).length} couleurs sombres, ` +
    `${Object.keys(space).length} espacements, ${Object.keys(fonts).length} polices.`,
)
