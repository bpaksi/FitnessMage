import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { useState } from 'react'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { Timeline, type TimelineEntry } from '@/components/shared/timeline'
import { showUndoableToast } from '@/components/shared/undo-toast'
import { Toaster } from '@/components/ui/sonner'
import { foodLabel } from '@/lib/utils/nutrition-format'
import { ENTRIES, LONG_NAME } from './fixtures'

function Example({ initial = ENTRIES, isLoading }: { initial?: TimelineEntry[]; isLoading?: boolean }) {
  const [entries, setEntries] = useState(initial)
  return (
    <>
      <Timeline
        entries={entries}
        isLoading={isLoading}
        emptyCtaHref="/log"
        onOpen={() => {}}
        onRemove={(entry) => {
          const before = entries
          setEntries(entries.filter((e) => e.id !== entry.id))
          showUndoableToast(`Removed ${foodLabel(entry.name, entry.servingSize)}`, () => setEntries(before))
        }}
      />
      <Toaster position="top-center" />
    </>
  )
}

const meta = { title: 'Shared/Timeline', component: Example } satisfies Meta<typeof Example>
export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Loading: Story = { args: { isLoading: true } }
export const Empty: Story = { args: { initial: [] } }

export const LongNameAndUnavailable: Story = {
  args: {
    initial: [{ ...ENTRIES[2], id: 'long', name: LONG_NAME, protein: null, calories: null }],
  },
  globals: { viewport: { value: 'narrow' } },
}

export const Unconfirmed: Story = { args: { initial: [{ ...ENTRIES[2], unconfirmed: true }] } }

export const Undo: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const name = 'Delete Chicken grain bowl (1 bowl)'
    // Sonner drops a toast raised before its Toaster has subscribed, just after mount.
    await new Promise((resolve) => setTimeout(resolve, 100))
    canvas.getByRole('button', { name }).focus()
    await userEvent.keyboard('{Enter}')
    await expect(canvas.queryByRole('button', { name })).toBeNull()
    // Focus moves to the next row instead of being lost.
    await expect(canvas.getByRole('button', { name: /^07:40/ })).toHaveFocus()

    await userEvent.click(await within(document.body).findByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(canvas.getByRole('button', { name })).toBeVisible())
  },
}
