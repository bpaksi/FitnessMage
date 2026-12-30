import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { ServingField, type OverlayStoryArgs } from './overlay-body'

function Example({ disabled, error }: OverlayStoryArgs) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button>Edit entry</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit entry</DialogTitle>
          <DialogDescription>Overnight oats (1 jar)</DialogDescription>
        </DialogHeader>
        <ServingField disabled={disabled} error={error} />
        <DialogFooter>
          <Button disabled={disabled}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

async function open(canvasElement: HTMLElement) {
  await userEvent.click(within(canvasElement).getByRole('button', { name: 'Edit entry' }))
  const dialog = await within(document.body).findByRole('dialog')
  return within(dialog)
}

const meta = { title: 'Components/Dialogs', component: Example } satisfies Meta<typeof Example>
export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvasElement }) => {
    await open(canvasElement)
  },
}

export const Focus: Story = {
  play: async ({ canvasElement }) => {
    const dialog = await open(canvasElement)
    // Focus moves into the dialog, then follows reading order.
    await waitFor(() => expect(dialog.getByLabelText('Servings')).toHaveFocus())
    await userEvent.tab()
    await expect(dialog.getByRole('button', { name: 'Save' })).toHaveFocus()
    await userEvent.tab()
    await expect(dialog.getByRole('button', { name: 'Close' })).toHaveFocus()
  },
}

export const Disabled: Story = {
  args: { disabled: true },
  play: async ({ canvasElement }) => {
    await open(canvasElement)
  },
}

export const Error: Story = {
  args: { error: true },
  play: async ({ canvasElement }) => {
    await open(canvasElement)
  },
}
