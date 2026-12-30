// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import DevicesPage from './page'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))
vi.mock('@/components/web/settings/linked-devices-section', () => ({
  LinkedDevicesSection: ({ onRevoke, onDelete }: Record<string, (id: string) => void>) => (
    <>
      <button onClick={() => onRevoke('d1')}>Revoke</button>
      <button onClick={() => onDelete('d1')}>Remove</button>
    </>
  ),
}))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('devices page offline', () => {
  it.each(['Revoke', 'Remove'])('reports a failed %s', async (action) => {
    const fetchMock = vi.fn().mockResolvedValueOnce(Response.json([]))
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    vi.stubGlobal('fetch', fetchMock)
    render(<DevicesPage />)

    fireEvent.click(await screen.findByRole('button', { name: action }))

    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(toast.success).not.toHaveBeenCalled()
  })
})
