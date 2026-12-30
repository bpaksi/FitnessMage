import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { Plus, Star, Trash2 } from 'lucide-react'
import { expect, userEvent, within } from 'storybook/test'
import { Button } from '@/components/ui/button'

const meta = { title: 'Components/Buttons', component: Button } satisfies Meta<typeof Button>
export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-3">
      <Button>Log food</Button>
      <Button variant="secondary">Scan</Button>
      <Button variant="outline">Cancel</Button>
      <Button variant="ghost">Skip</Button>
      <Button variant="link">Learn more</Button>
      <Button variant="destructive">
        <Trash2 aria-hidden="true" /> Delete
      </Button>
      <Button size="sm">Small</Button>
      <Button size="lg">Large</Button>
      <Button size="icon" aria-label="Add food">
        <Plus aria-hidden="true" />
      </Button>
      <Button size="icon-xs" variant="ghost" aria-label="Pin as usual">
        <Star aria-hidden="true" />
      </Button>
    </div>
  ),
}

export const Focus: Story = {
  render: () => <Button>Log food</Button>,
  play: async ({ canvasElement }) => {
    await userEvent.tab()
    await expect(within(canvasElement).getByRole('button')).toHaveFocus()
  },
}

export const Disabled: Story = {
  render: () => (
    <div className="flex gap-3">
      <Button disabled>Saving…</Button>
      <Button variant="outline" disabled>
        Cancel
      </Button>
    </div>
  ),
}

export const Error: Story = {
  render: () => (
    <div className="flex flex-col items-start gap-2">
      <Button variant="outline" aria-invalid="true" aria-describedby="button-error">
        Choose a serving
      </Button>
      <p id="button-error" className="text-destructive text-sm">
        ⚠ Error: pick a serving before logging.
      </p>
    </div>
  ),
}
