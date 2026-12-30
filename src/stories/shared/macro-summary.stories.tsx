import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, within } from 'storybook/test'
import { MacroSummary } from '@/components/shared/macro-summary'
import { ABOVE, TARGETS, TYPICAL } from './fixtures'

const meta = {
  title: 'Shared/Macro display',
  component: MacroSummary,
  args: { totals: TYPICAL, targets: TARGETS },
} satisfies Meta<typeof MacroSummary>
export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const AboveTarget: Story = {
  args: { totals: ABOVE },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText(/335 kcal above target/)).toBeVisible()
    await expect(canvas.getByRole('progressbar', { name: 'Calories' })).toHaveAttribute(
      'aria-valuetext',
      '2,435 of 2,100 kcal, 116%, 335 kcal above target'
    )
  },
}

export const Loading: Story = { args: { isLoading: true } }

export const Empty: Story = { args: { totals: { calories: 0, protein: 0, carbs: 0, fat: 0 } } }

export const Partial: Story = { args: { incomplete: ['fat'] } }

export const UnavailableNutrient: Story = { args: { totals: { ...TYPICAL, fat: null } } }
