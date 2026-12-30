import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, userEvent, within } from 'storybook/test'
import { TargetBarChart, type ChartDay } from '@/components/shared/target-bar-chart'

const WEEK: ChartDay[] = [
  { label: 'Mon', value: 1980 },
  { label: 'Tue', value: 2435 },
  { label: 'Wed', value: null },
  { label: 'Thu', value: 2050 },
  { label: 'Fri', value: 1870 },
  { label: 'Sat', value: 1185, inProgress: true },
  { label: 'Sun', value: null },
]

const meta = {
  title: 'Shared/Chart',
  component: TargetBarChart,
  args: { title: 'Calories', days: WEEK, target: 2100, unit: ' kcal', color: 'var(--calories)' },
} satisfies Meta<typeof TargetBarChart>
export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(
      canvas.getByText(
        '5 of 7 days logged. Average 2,084 kcal a completed logged day, 99% of the 2,100 kcal target. 1 day above target.'
      )
    ).toBeVisible()
    await userEvent.click(canvas.getByText('Show values'))
    await expect(canvas.getByRole('row', { name: /Wed Not logged/ })).toBeVisible()
  },
}

export const Loading: Story = { args: { isLoading: true } }
export const Empty: Story = { args: { days: WEEK.map((d) => ({ ...d, value: null })) } }
export const Narrow: Story = { globals: { viewport: { value: 'narrow' } } }
