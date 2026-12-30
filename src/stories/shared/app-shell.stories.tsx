import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, within } from 'storybook/test'
import { AppShell } from '@/components/shared/app-shell'
import { MacroSummary } from '@/components/shared/macro-summary'
import { Timeline } from '@/components/shared/timeline'
import { ENTRIES, TARGETS, TYPICAL } from './fixtures'

const meta = {
  title: 'Shared/App shell',
  component: AppShell,
  parameters: { layout: 'fullscreen' },
  args: {
    pathname: '/today',
    children: (
      <div className="mx-auto max-w-2xl space-y-6">
        <h1 className="text-xl font-semibold">Today</h1>
        <MacroSummary totals={TYPICAL} targets={TARGETS} />
        <Timeline entries={ENTRIES} onOpen={() => {}} onRemove={() => {}} />
      </div>
    ),
  },
} satisfies Meta<typeof AppShell>
export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const nav = within(within(canvasElement).getByRole('navigation', { name: 'Main' }))
    await expect(nav.getByRole('link', { name: 'Today' })).toHaveAttribute('aria-current', 'page')
  },
}

export const Narrow: Story = { globals: { viewport: { value: 'narrow' } } }
export const Desktop: Story = { globals: { viewport: { value: 'desktop' } } }
