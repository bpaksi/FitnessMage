import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { useState } from 'react'
import { expect, userEvent, within } from 'storybook/test'
import type { MacroValues } from '@/components/shared/macro-summary'
import { PortionControl } from '@/components/shared/portion-control'
import { LONG_NAME, TARGETS, TYPICAL } from './fixtures'

interface Args {
  name?: string
  servingSize?: string | null
  perServing?: MacroValues
  otherTotals?: MacroValues
}

function Example({
  name = 'Greek yogurt cup',
  servingSize = '170 g',
  perServing = { calories: 150, protein: 17, carbs: 8, fat: 5 },
  otherTotals = TYPICAL,
}: Args) {
  const [servings, setServings] = useState(1)
  return (
    <div className="max-w-sm">
      <PortionControl
        name={name}
        servingSize={servingSize}
        perServing={perServing}
        servings={servings}
        onServingsChange={setServings}
        otherTotals={otherTotals}
        targets={TARGETS}
      />
    </div>
  )
}

const meta = { title: 'Shared/Portion control', component: Example } satisfies Meta<typeof Example>
export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const ServingPreview: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const preview = canvas.getByRole('group', { name: 'Serving preview' })
    await expect(preview).toHaveTextContent('150 kcal → 1,335 kcal of 2,100 kcal · 63%')

    const amount = canvas.getByRole('textbox', { name: 'Amount in g' })
    await userEvent.clear(amount)
    await userEvent.type(amount, '340{Enter}')
    await expect(preview).toHaveTextContent('300 kcal → 1,485 kcal of 2,100 kcal · 70%')
  },
}

export const AboveTarget: Story = { args: { otherTotals: { calories: 2050, protein: 120, carbs: 225, fat: 68 } } }

export const UnavailableNutrient: Story = { args: { perServing: { calories: 150, protein: null, carbs: 8, fat: 5 } } }

export const LongNameNoServing: Story = {
  args: { name: LONG_NAME, servingSize: null },
  globals: { viewport: { value: 'narrow' } },
}
