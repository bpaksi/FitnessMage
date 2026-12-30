// @vitest-environment jsdom
import { composeStories, setProjectAnnotations } from '@storybook/react'
import { cleanup, render, screen } from '@testing-library/react'
import { toast } from 'sonner'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import preview from '../../.storybook/preview'
import * as appShell from '@/stories/shared/app-shell.stories'
import * as charts from '@/stories/shared/charts.stories'
import * as dayPicker from '@/stories/shared/day-picker.stories'
import * as macros from '@/stories/shared/macro-summary.stories'
import * as portion from '@/stories/shared/portion-control.stories'
import * as panel from '@/stories/shared/responsive-panel.stories'
import * as states from '@/stories/shared/states.stories'
import * as timeline from '@/stories/shared/timeline.stories'
import * as usuals from '@/stories/shared/usuals.stories'
import { violations } from './axe'
import './jsdom-setup'

// The empty state's button navigates; there is no Next router here.
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }) }))

// vaul injects exit animations, and jsdom never ends one, so a closed sheet would stay mounted.
for (const style of document.head.querySelectorAll('style')) {
  if (style.textContent?.includes('data-vaul')) style.remove()
}

const annotations = setProjectAnnotations([preview])
beforeAll(annotations.beforeAll)

afterEach(() => {
  toast.dismiss()
  cleanup()
  document.body.removeAttribute('style')
})

const modules = { appShell, charts, dayPicker, macros, portion, panel, states, timeline, usuals }

/** jsdom has no layout: this only switches what the components ask matchMedia. */
function screenWidth(wide: boolean) {
  window.matchMedia = (query: string) =>
    ({
      matches: wide && query === '(min-width: 768px)',
      media: query,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
    }) as unknown as MediaQueryList
}

describe.each(Object.entries(modules))('shared %s stories', (_, module) => {
  it.each(Object.entries(composeStories(module) as Record<string, { run: () => Promise<void> }>))(
    '%s passes its interaction and axe checks',
    async (_, Story) => {
      screenWidth(false)
      await Story.run()
      expect(await violations()).toEqual([])
    }
  )
})

describe('sheet and panel', () => {
  const { ControlledKeyboardFocus, KeyboardFocus, Open } = composeStories(panel)

  it.each([
    [false, 'bottom'],
    [true, 'right'],
  ])('opens with wide=%s from the %s', async (wide, direction) => {
    screenWidth(wide)
    await Open.run()
    expect(document.querySelector('[role="dialog"]')?.getAttribute('data-vaul-drawer-direction')).toBe(direction)
  })

  it.each([
    ['its trigger', KeyboardFocus],
    ['controlled state', ControlledKeyboardFocus],
  ])('keeps keyboard focus as a desktop panel opened by %s', async (_, Story) => {
    screenWidth(true)
    await Story.run()
  })
})

describe('review follow-ups', () => {
  it('reads the empty chart guidance to screen readers', () => {
    const { Empty } = composeStories(charts)
    render(<Empty />)
    expect(screen.getByText('Log a day to see it here').closest('[aria-hidden="true"]')).toBeNull()
  })
})
