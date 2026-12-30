// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { AmountInput } from './amount-input'

function Harness({ servingSize = '100g' }: { servingSize?: string }) {
  const [servings, setServings] = useState(1)
  return (
    <>
      <AmountInput foodKey="Egg|" servingSize={servingSize} servings={servings} onServingsChange={setServings} />
      <output>{servings}</output>
    </>
  )
}

const type = (name: string | RegExp, value: string) =>
  fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } })
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const servings = () => screen.getByRole('status').textContent

afterEach(() => {
  cleanup()
  localStorage.clear()
})

describe('counting a food measured by weight', () => {
  it('turns a count into servings', () => {
    render(<Harness />)
    press('Count')
    expect(servings()).toBe('0') // the weight of one is not known yet

    type(/Each one weighs/, '50')
    type('Count', '3')
    expect(servings()).toBe('1.5')
  })

  it('remembers the weight of one', () => {
    render(<Harness />)
    press('Count')
    type(/Each one weighs/, '50')
    cleanup()

    render(<Harness />)
    press('Count')
    expect(servings()).toBe('0.5')
    press('Increase count')
    expect(servings()).toBe('1')
  })

  it('returns to a loggable weight when counting is abandoned', () => {
    render(<Harness />)
    press('Count')
    press('Weight (g)')
    expect(servings()).toBe('1')
  })

  it('offers no count for a volume', () => {
    render(<Harness servingSize="1 cup" />)
    expect(screen.queryByRole('button', { name: 'Count' })).toBeNull()
  })
})
