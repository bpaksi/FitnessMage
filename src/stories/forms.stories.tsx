import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { CircleAlert } from 'lucide-react'
import { expect, userEvent, within } from 'storybook/test'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

function Fields({ disabled, error }: { disabled?: boolean; error?: boolean }) {
  return (
    <form className="flex max-w-xs flex-col gap-4" aria-label="Log an entry">
      <div className="flex flex-col gap-2">
        <Label htmlFor="food">Food</Label>
        <Input
          id="food"
          defaultValue={error ? '' : 'Overnight oats (1 jar)'}
          disabled={disabled}
          aria-invalid={error || undefined}
          aria-describedby={error ? 'food-error' : undefined}
        />
        {error && (
          <p id="food-error" className="text-destructive flex items-center gap-1.5 text-sm">
            <CircleAlert aria-hidden="true" className="size-4" /> Enter a food name.
          </p>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="meal">Meal (optional)</Label>
        <Select defaultValue="breakfast" disabled={disabled}>
          <SelectTrigger id="meal" className="w-full" aria-invalid={error || undefined}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="breakfast">Breakfast</SelectItem>
            <SelectItem value="lunch">Lunch</SelectItem>
            <SelectItem value="dinner">Dinner</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </form>
  )
}

const meta = { title: 'Components/Forms', component: Fields } satisfies Meta<typeof Fields>
export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Focus: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.tab()
    await expect(within(canvasElement).getByLabelText('Food')).toHaveFocus()
  },
}

export const Disabled: Story = { args: { disabled: true } }

export const Error: Story = { args: { error: true } }
