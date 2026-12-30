// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from '@testing-library/react'
import { SWRConfig } from 'swr'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useFoodSearch } from './use-food-search'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function search(respond: () => Response) {
  const fetchMock = vi.fn(async () => respond())
  vi.stubGlobal('fetch', fetchMock)
  const hook = renderHook(() => useFoodSearch('oats'), {
    wrapper: ({ children }) => (
      <SWRConfig value={{ provider: () => new Map(), errorRetryInterval: 1 }}>{children}</SWRConfig>
    ),
  })
  return { ...hook, fetchMock }
}

describe('useFoodSearch', () => {
  it('says when only saved foods were searched', async () => {
    const { result } = search(() =>
      Response.json([], { headers: { 'X-Food-Provider-Status': 'unavailable' } }),
    )

    await waitFor(() => expect(result.current.partial).toBe(true))
  })

  it('does not retry a provider outage on its own', async () => {
    const { result, fetchMock } = search(() =>
      Response.json({ error: 'Down.', code: 'PROVIDER_UNAVAILABLE' }, { status: 503 }),
    )

    await waitFor(() => expect(result.current.error).toBeTruthy())
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(fetchMock).toHaveBeenCalledOnce()
  })
})
