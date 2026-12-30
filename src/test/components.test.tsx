// @vitest-environment jsdom
import { readdirSync, readFileSync } from 'node:fs'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { MacroProgressBar } from '@/components/mobile/macro-progress-bar'
import { StatusCell } from '@/components/mobile/weekly/status-cell'
import { Button } from '@/components/ui/button'

afterEach(cleanup)

describe('non-colour status cues', () => {
  it('says how far above target in text, not only colour', () => {
    render(<MacroProgressBar label="Fat" current={95} goal={70} color="var(--fat)" unit="g" />)
    expect(screen.getByText(/25g above target/).textContent).toContain('▲')
    expect(screen.getByRole('progressbar').getAttribute('aria-valuetext')).toBe(
      '95 of 70g, 136%, 25g above target'
    )
  })

  it('says so when the overage is under one unit', () => {
    render(<MacroProgressBar label="Fat" current={70.4} goal={70} color="var(--fat)" unit="g" />)
    expect(screen.getByText(/0\.4g above target/)).toBeTruthy()
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('70')
  })

  it('shows what is left when under target', () => {
    render(<MacroProgressBar label="Fat" current={32} goal={70} color="var(--fat)" unit="g" />)
    expect(screen.getByText(/38 left/)).toBeTruthy()
    expect(screen.queryByText(/above target/)).toBeNull()
  })

  it.each([
    [{ value: 100, isToday: false }, 'Target met'],
    [{ value: 200, isToday: false }, 'Above target'],
    [{ value: 10, isToday: false }, 'Target not met'],
    [{ value: 10, isToday: true }, 'In progress'],
    [{ value: null, isToday: false }, 'Not logged'],
  ])('names the week status %o', (props, name) => {
    render(<StatusCell goal={100} isFuture={false} color="var(--fat)" {...props} />)
    expect(screen.getByRole('img', { name })).toBeTruthy()
  })
})

describe('touch targets', () => {
  // Layout is verified in a browser; this guards the size classes.
  it.each(['default', 'xs', 'sm', 'lg', 'icon', 'icon-xs', 'icon-sm', 'icon-lg'] as const)(
    'button size %s is at least 44px tall',
    (size) => {
      render(<Button size={size}>x</Button>)
      expect(screen.getByRole('button').className).toMatch(/(^| )(h|size)-(11|12)( |$)/)
    }
  )
})

describe('field borders', () => {
  // --border is decorative (1.5:1); a field needs the shared --input border (3:1).
  it('are not overridden with the decorative border', () => {
    const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) =>
      f.endsWith('.tsx')
    )
    const offenders = files.filter((file) =>
      /(<(Input|SelectTrigger)\b(\{[^{}]*(\{[^{}]*\}[^{}]*)*\}|[^{}>])*|(INPUT_CLASS|inputClass) = ')(?<![\w-])border-border\b/.test(
        readFileSync(`src/${file}`, 'utf8')
      )
    )
    expect(offenders).toEqual([])
  })
})
