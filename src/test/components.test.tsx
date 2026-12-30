// @vitest-environment jsdom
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
      '95 of 70g, 25g above target'
    )
  })

  it('shows what is left when under target', () => {
    render(<MacroProgressBar label="Fat" current={32} goal={70} color="var(--fat)" unit="g" />)
    expect(screen.getByText(/38 left/)).toBeTruthy()
    expect(screen.queryByText(/above target/)).toBeNull()
  })

  it.each([
    [{ value: 100, isToday: false }, 'Target met'],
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
