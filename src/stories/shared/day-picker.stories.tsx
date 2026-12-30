import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { useState } from 'react'
import { expect, userEvent, within } from 'storybook/test'
import { DayPicker } from '@/components/shared/day-picker'

const TODAY = '2027-03-13'

function Example() {
  const [date, setDate] = useState(TODAY)
  return <DayPicker date={date} today={TODAY} onDateChange={setDate} />
}

const meta = { title: 'Shared/Day picker', component: Example } satisfies Meta<typeof Example>
export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const DateChanges: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const next = canvas.getByRole('button', { name: 'Next day' })
    await expect(next).toHaveAttribute('aria-disabled', 'true')

    await userEvent.click(canvas.getByRole('button', { name: 'Previous day' }))
    await expect(canvas.getByText('Yesterday')).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: 'Previous day' }))
    await expect(canvas.getByText('Thu, Mar 11')).toBeVisible()

    next.focus()
    await userEvent.keyboard('{Enter}{Enter}{Enter}')
    await expect(canvas.getByText('Today')).toBeVisible()
    await expect(next).toHaveFocus()
  },
}
