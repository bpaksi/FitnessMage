// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Units } from '@/lib/types/settings'
import { MacroCalculatorSection } from './macro-calculator-section'

function Harness({ save }: { save: () => Promise<boolean> }) {
  const [units, setUnits] = useState<Units>('imperial')
  return (
    <MacroCalculatorSection
      units={units}
      onApply={() => {}}
      onUnitsChange={async (next) => {
        const saved = await save()
        if (saved) setUnits(next)
        return saved
      }}
    />
  )
}

const weight = () => screen.getByRole<HTMLInputElement>('spinbutton')
const kg = () => screen.getByRole<HTMLButtonElement>('button', { name: 'kg' })

afterEach(cleanup)

describe('macro calculator weight unit', () => {
  it('converts once when pressed again before the save finishes', async () => {
    let finish: (saved: boolean) => void = () => {}
    const save = vi.fn(() => new Promise<boolean>((resolve) => (finish = resolve)))
    render(<Harness save={save} />)

    fireEvent.click(kg())
    fireEvent.click(kg())
    finish(true)

    await waitFor(() => expect(kg().disabled).toBe(false))
    expect(save).toHaveBeenCalledTimes(1)
    expect(weight().value).toBe('77')
  })

  it('leaves the weight alone when the save fails', async () => {
    render(<Harness save={async () => false} />)
    fireEvent.click(kg())
    await waitFor(() => expect(kg().disabled).toBe(false))
    expect(weight().value).toBe('170')
  })
})
