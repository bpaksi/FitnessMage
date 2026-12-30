import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { toast } from 'sonner'
import { expect, userEvent, within } from 'storybook/test'
import { Button } from '@/components/ui/button'
import { Toaster } from '@/components/ui/sonner'

type Kind = 'default' | 'disabled' | 'error'

function show(kind: Kind) {
  const options = { id: kind, duration: Infinity }
  if (kind === 'error') {
    toast.error('Error: could not save the entry', { ...options, description: 'Check your connection and try again.' })
  } else if (kind === 'disabled') {
    toast('Undo is no longer available', {
      ...options,
      action: (
        <Button size="sm" disabled className="ml-auto">
          Undo
        </Button>
      ),
    })
  } else {
    toast('Added Overnight oats (1 jar)', { ...options, action: { label: 'Undo', onClick: () => {} } })
  }
}

function Example({ kind = 'default' }: { kind?: Kind }) {
  return (
    <>
      <Button onClick={() => show(kind)}>Show toast</Button>
      <Toaster position="bottom-center" />
    </>
  )
}

async function open(canvasElement: HTMLElement, message: RegExp) {
  toast.dismiss()
  await userEvent.click(within(canvasElement).getByRole('button', { name: 'Show toast' }))
  await within(document.body).findByText(message)
}

const meta = { title: 'Components/Toasts', component: Example } satisfies Meta<typeof Example>
export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvasElement }) => open(canvasElement, /Added Overnight oats/),
}

export const Focus: Story = {
  play: async ({ canvasElement }) => {
    await open(canvasElement, /Added Overnight oats/)
    const undo = within(document.body).getByRole('button', { name: 'Undo' })
    // Keyboard only: Sonner's Alt+T moves to the toast list, then Tab reaches the action.
    await userEvent.keyboard('{Alt>}[KeyT]{/Alt}')
    await userEvent.tab()
    await userEvent.tab()
    await expect(undo).toHaveFocus()
  },
}

export const Disabled: Story = {
  args: { kind: 'disabled' },
  play: async ({ canvasElement }) => open(canvasElement, /no longer available/),
}

export const Error: Story = {
  args: { kind: 'error' },
  play: async ({ canvasElement }) => open(canvasElement, /could not save/),
}
