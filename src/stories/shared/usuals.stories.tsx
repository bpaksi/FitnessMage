import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { useState } from 'react'
import { expect, fn, userEvent, within } from 'storybook/test'
import { showUndoableToast } from '@/components/shared/undo-toast'
import { Usuals, type UsualItem } from '@/components/shared/usuals'
import { WaterAction } from '@/components/shared/water-action'
import { Toaster } from '@/components/ui/sonner'
import { foodLabel } from '@/lib/utils/nutrition-format'
import { LONG_NAME } from './fixtures'

const ITEMS: UsualItem[] = [
  { id: 'oats', name: 'Overnight oats', servingSize: '1 jar', calories: 420 },
  { id: 'yogurt', name: 'Greek yogurt cup', servingSize: '170 g', calories: 150 },
  { id: 'coffee', name: 'Coffee with milk', servingSize: '12 fl oz', calories: 60 },
]

const meta = {
  title: 'Shared/Usuals and water',
  component: Usuals,
  args: { items: ITEMS, onLog: fn(), emptyCtaHref: '/log' },
} satisfies Meta<typeof Usuals>
export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Loading: Story = { args: { isLoading: true } }
export const Empty: Story = { args: { items: [] } }

export const Pending: Story = {
  args: { pendingId: 'oats' },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: /Overnight oats/ }))
    await expect(args.onLog).not.toHaveBeenCalled()
  },
}

export const Offline: Story = { args: { offline: true } }

export const LongNameAndUnavailable: Story = {
  args: { items: [{ id: 'long', name: LONG_NAME, servingSize: '1 jar', calories: null }, ITEMS[1]] },
  globals: { viewport: { value: 'narrow' } },
}

function Day() {
  const [calories, setCalories] = useState(1185)
  const [water, setWater] = useState(4)
  return (
    <div className="flex max-w-sm flex-col items-start gap-4">
      <p>{calories.toLocaleString('en-US')} kcal today</p>
      <Usuals
        items={ITEMS}
        onLog={(item) => {
          setCalories((c) => c + (item.calories ?? 0))
          showUndoableToast(`Added ${foodLabel(item.name, item.servingSize)}`, () =>
            setCalories((c) => c - (item.calories ?? 0))
          )
        }}
      />
      <WaterAction
        logged={water}
        target={8}
        onAdd={() => {
          setWater((w) => w + 1)
          showUndoableToast('Added 1 glass of water', () => setWater((w) => w - 1))
        }}
      />
      <Toaster position="top-center" />
    </div>
  )
}

export const UndoUsual: Story = {
  render: () => <Day />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: /Overnight oats/ }))
    await expect(canvas.getByText('1,605 kcal today')).toBeVisible()
    await userEvent.click(await within(document.body).findByRole('button', { name: 'Undo' }))
    await expect(await canvas.findByText('1,185 kcal today')).toBeVisible()
  },
}

export const UndoWater: Story = {
  render: () => <Day />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const add = canvas.getByRole('button', { name: /Add water/ })
    await userEvent.click(add)
    await expect(add).toHaveTextContent('5 of 8 glasses · 62%')
    await userEvent.click(await within(document.body).findByRole('button', { name: 'Undo' }))
    await expect(add).toHaveTextContent('4 of 8 glasses · 50%')
  },
}

export const WaterOffline: Story = {
  render: () => <WaterAction logged={null} target={8} onAdd={() => {}} offline />,
}
