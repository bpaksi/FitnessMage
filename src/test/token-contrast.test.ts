import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { TOKEN_PAIRS } from '@/lib/constants/token-pairs'
import { contrastRatio } from '@/lib/utils/contrast'

const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8')
const root = /:root \{([\s\S]*?)\n\}/.exec(css)![1]
const tokens = Object.fromEntries(
  [...root.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/gi)].map((m) => [m[1], m[2]])
)

describe('design token contrast', () => {
  it.each(TOKEN_PAIRS)('$fg on $bg is at least $min:1', ({ fg, bg, min }) => {
    expect(contrastRatio(tokens[fg], tokens[bg])).toBeGreaterThanOrEqual(min)
  })

  it('computes the WCAG reference ratio', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21)
  })
})
