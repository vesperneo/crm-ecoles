import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const read = (relativePath: string) =>
  readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf-8')

function readBlock(source: string, pattern: RegExp, label: string): string {
  const match = source.match(pattern)
  if (!match) throw new Error(`Bloc introuvable dans app/globals.css : ${label}`)
  return match[1].replace(/\/\*[\s\S]*?\*\//g, '')
}

function parseDeclarations(block: string): Record<string, string> {
  const tokens: Record<string, string> = {}
  for (const rawLine of block.split('\n')) {
    const match = rawLine.trim().match(/^--([a-z0-9-]+):\s*([^;]+);$/)
    if (match) tokens[match[1]] = match[2].trim()
  }
  return tokens
}

type TokenValue = { $value: string; $type: string }
type TokenFile = {
  color: Record<string, TokenValue>
  dark: Record<string, TokenValue>
  font: Record<string, TokenValue>
  semantic: {
    color: Record<string, TokenValue>
    dark: { color: Record<string, TokenValue> }
    font: Record<string, TokenValue>
    space: Record<string, TokenValue>
  }
  space: Record<string, TokenValue>
}

function loadRuntime() {
  const css = read('../app/globals.css')
  const light = parseDeclarations(
    readBlock(css, /^:root\s*\{([\s\S]*?)^\}/m, ':root'),
  )
  const dark = parseDeclarations(
    readBlock(
      css,
      /@media\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*:root\s*\{([\s\S]*?)\}\s*\}/,
      '@media (prefers-color-scheme: dark)',
    ),
  )
  return { light, dark }
}

describe('design tokens', () => {
  it('tokens.json mirrors the runtime light, dark, space and semantic tokens', () => {
    const { light, dark } = loadRuntime()
    const tokens = JSON.parse(
      read('../design-system/crm-ecoles/tokens.json'),
    ) as TokenFile

    const lightColors = Object.fromEntries(
      Object.entries(light)
        .filter(([name]) => !name.startsWith('space-'))
        .map(([name, value]) => [name, value.toLowerCase()]),
    )
    const jsonColors = Object.fromEntries(
      Object.entries(tokens.color).map(([name, token]) => [
        name,
        token.$value.toLowerCase(),
      ]),
    )
    expect(jsonColors).toEqual(lightColors)

    expect(
      Object.fromEntries(
        Object.entries(tokens.dark).map(([name, token]) => [
          name,
          token.$value.toLowerCase(),
        ]),
      ),
    ).toEqual(
      Object.fromEntries(
        Object.entries(dark).map(([name, value]) => [
          name,
          value.toLowerCase(),
        ]),
      ),
    )

    const spaces = Object.fromEntries(
      Object.entries(light)
        .filter(([name]) => name.startsWith('space-'))
        .map(([name, value]) => [name.slice('space-'.length), value]),
    )
    expect(
      Object.fromEntries(
        Object.entries(tokens.space).map(([name, token]) => [
          name,
          token.$value,
        ]),
      ),
    ).toEqual(spaces)

    for (const [name, token] of Object.entries(tokens.semantic.color)) {
      expect(token.$value).toBe(`{color.${name}}`)
      expect(tokens.color[name]).toBeDefined()
    }
    for (const [name, token] of Object.entries(tokens.semantic.dark.color)) {
      expect(token.$value).toBe(`{dark.${name}}`)
      expect(tokens.dark[name]).toBeDefined()
    }
    for (const [name, token] of Object.entries(tokens.semantic.space)) {
      expect(token.$value).toBe(`{space.${name}}`)
      expect(tokens.space[name]).toBeDefined()
    }
  })

  it('tokens.css mirrors runtime colors, spaces and dark overrides', () => {
    const { light, dark } = loadRuntime()
    const css = read('../design-system/crm-ecoles/tokens.css')
    const lightTokens = parseDeclarations(
      readBlock(css, /^:root\s*\{([\s\S]*?)^\}/m, 'tokens.css :root'),
    )
    const darkTokens = parseDeclarations(
      readBlock(
        css,
        /@media\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*:root\s*\{([\s\S]*?)\}\s*\}/,
        'tokens.css dark',
      ),
    )

    const expectedLight = Object.fromEntries(
      Object.entries(light).map(([name, value]) => [
        name.startsWith('space-') ? name : `color-${name}`,
        value,
      ]),
    )
    const expectedDark = Object.fromEntries(
      Object.entries(dark).map(([name, value]) => [`color-${name}`, value]),
    )

    const actualLight = Object.fromEntries(
      Object.entries(lightTokens).filter(([name]) => !name.startsWith('font-')),
    )
    expect(actualLight).toEqual(expectedLight)
    expect(darkTokens).toEqual(expectedDark)
  })

  it('declares Latin and Arabic font families in both token files', () => {
    const tokens = JSON.parse(
      read('../design-system/crm-ecoles/tokens.json'),
    ) as TokenFile
    const css = read('../design-system/crm-ecoles/tokens.css')

    expect(Object.keys(tokens.font).sort()).toEqual([
      'arabic',
      'arabicHeading',
      'body',
      'heading',
      'mono',
    ])
    expect(tokens.font.body.$value).toContain('Fira Sans')
    expect(tokens.font.body.$value).toContain('Noto Sans Arabic')
    expect(tokens.font.heading.$value).toContain('Fira Code')
    expect(tokens.font.heading.$value).toContain('Noto Naskh Arabic')
    expect(tokens.font.arabic.$value).toContain('Noto Sans Arabic')
    expect(tokens.font.arabicHeading.$value).toContain('Noto Naskh Arabic')

    for (const tokenName of [
      '--font-heading',
      '--font-body',
      '--font-mono',
      '--font-arabic',
      '--font-arabic-heading',
    ]) {
      expect(css).toContain(`${tokenName}:`)
    }
  })
})
