// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FoodPicker } from './food-picker'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function search() {
  render(<FoodPicker onSelect={() => {}} />)
  fireEvent.change(screen.getByPlaceholderText('Search by name or brand...'), {
    target: { value: 'oats' },
  })
}

const food = { id: 'oats', name: 'Oats', serving_size: '40 g', calories: 150 }

describe('web food search', () => {
  it('says the search failed, not that nothing matched, when offline', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    search()

    expect((await screen.findByRole('alert')).textContent).toContain('Check your connection')
    expect(screen.queryByText('No foods found')).toBeNull()
  })

  it('says when only saved foods could be searched', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () =>
      Response.json([food], { headers: { 'X-Food-Provider-Status': 'unavailable' } }),
    ))
    search()

    expect((await screen.findByRole('status')).textContent).toContain('saved foods only')
  })
})
