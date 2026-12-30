// @vitest-environment jsdom
// The renderer package: the Next preset's entry needs its Vite plugin, which these stories do not.
import { composeStories, setProjectAnnotations } from '@storybook/react'
import { cleanup } from '@testing-library/react'
import axe from 'axe-core'
import { toast } from 'sonner'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import preview from '../../.storybook/preview'
import * as buttons from '@/stories/button.stories'
import * as dialogs from '@/stories/dialog.stories'
import * as forms from '@/stories/forms.stories'
import * as sheets from '@/stories/sheet.stories'
import * as toasts from '@/stories/toast.stories'
import './jsdom-setup'

const annotations = setProjectAnnotations([preview])
beforeAll(annotations.beforeAll)

afterEach(() => {
  toast.dismiss()
  cleanup()
  document.body.removeAttribute('style')
})

// jsdom has no layout, so colour contrast is covered by token-contrast.test.ts.
async function violations() {
  const result = await axe.run(document.body, {
    rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
  })
  return result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' | ')}`)
}

const modules = { buttons, forms, dialogs, sheets, toasts }

describe.each(Object.entries(modules))('%s stories', (_, module) => {
  const stories = Object.entries(composeStories(module))

  it('cover default, focus, disabled and error states', () => {
    expect(stories.map(([name]) => name)).toEqual(
      expect.arrayContaining(['Default', 'Focus', 'Disabled', 'Error'])
    )
  })

  it.each(stories)('%s passes its interaction and axe checks', async (_, Story) => {
    await Story.run()
    expect(await violations()).toEqual([])
  })
})
