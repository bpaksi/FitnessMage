import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { useState } from 'react'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { PortionControl } from '@/components/shared/portion-control'
import { ResponsivePanel } from '@/components/shared/responsive-panel'
import { Button } from '@/components/ui/button'
import { TARGETS, TYPICAL } from './fixtures'

function Content() {
  const [servings, setServings] = useState(1)
  return (
    <PortionControl
      name="Greek yogurt cup"
      servingSize="170 g"
      perServing={{ calories: 150, protein: 17, carbs: 8, fat: 5 }}
      servings={servings}
      onServingsChange={setServings}
      otherTotals={TYPICAL}
      targets={TARGETS}
    />
  )
}

function Example({ controlled = false }: { controlled?: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      {controlled && <Button onClick={() => setOpen(true)}>Edit entry</Button>}
      <ResponsivePanel
        title="Edit portion"
        description="The same content in a phone sheet and a desktop panel."
        trigger={controlled ? undefined : <Button>Edit entry</Button>}
        open={controlled ? open : undefined}
        onOpenChange={controlled ? setOpen : undefined}
        footer={<Button>Save</Button>}
      >
        <Content />
      </ResponsivePanel>
    </>
  )
}

/** Opens from the keyboard, stays trapped, and returns focus on Escape. */
async function keyboard(canvasElement: HTMLElement) {
  const opener = within(canvasElement).getByRole('button', { name: 'Edit entry' })
  opener.focus()
  await userEvent.keyboard('{Enter}')
  const dialog = await within(document.body).findByRole('dialog', { name: 'Edit portion' })
  await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true))
  for (let i = 0; i < 8; i++) {
    await userEvent.tab()
    await expect(dialog.contains(document.activeElement)).toBe(true)
  }
  await userEvent.keyboard('{Escape}')
  await waitFor(() => expect(opener).toHaveFocus())
}

const meta = { title: 'Shared/Sheet and panel', component: Example } satisfies Meta<typeof Example>
export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Open: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Edit entry' }))
    await within(document.body).findByRole('dialog')
  },
}

export const KeyboardFocus: Story = { play: async ({ canvasElement }) => keyboard(canvasElement) }

export const ControlledKeyboardFocus: Story = {
  args: { controlled: true },
  play: async ({ canvasElement }) => keyboard(canvasElement),
}

export const NarrowSheet: Story = { ...Open, globals: { viewport: { value: 'narrow' } } }
