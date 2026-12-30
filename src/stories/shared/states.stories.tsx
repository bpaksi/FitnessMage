import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { useState } from 'react'
import { expect, userEvent, within } from 'storybook/test'
import { RequestErrorBanner } from '@/components/mobile/request-error-banner'
import { OfflineNotice } from '@/components/shared/offline-notice'
import { Timeline } from '@/components/shared/timeline'
import { ENTRIES } from './fixtures'

function Retry() {
  const [failed, setFailed] = useState(true)
  return (
    <div className="space-y-4">
      {failed && <RequestErrorBanner message="Unable to load food log." onRetry={() => setFailed(false)} />}
      {!failed && <Timeline entries={ENTRIES} onOpen={() => {}} onRemove={() => {}} />}
    </div>
  )
}

const meta = { title: 'Shared/Offline and retry', component: Retry } satisfies Meta<typeof Retry>
export default meta
type Story = StoryObj<typeof meta>

export const RetryAfterFailure: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Retry' }))
    await expect(canvas.getByRole('heading', { name: 'Timeline' })).toBeVisible()
  },
}

export const Offline: Story = {
  render: () => (
    <div className="space-y-4">
      <OfflineNotice />
      <Timeline entries={ENTRIES} onOpen={() => {}} onRemove={() => {}} />
    </div>
  ),
}
