// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import MealsPage from '@/app/(web)/meals/page'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

const food = {
  id: 'oats',
  name: 'Oats',
  brand: null,
  serving_size: '40 g',
  calories: 150,
  protein: 5,
  carbs: 27,
  fat: 3,
}
const preview = { ...food, id: '', name: 'Kefir', catalog_token: 'signed' }
const meal = {
  id: 'meal-1',
  name: 'Porridge',
  total_servings: 1,
  foods: [{ id: 'mf-1', servings: 1, food }],
}

/** Writes answer from this queue; an Error stands for a lost connection. */
let writes: (Response | Error | Promise<Response>)[]
let sent: { url: string; method: string; body: unknown }[]

beforeEach(() => {
  writes = []
  sent = []
  vi.clearAllMocks()
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (!init?.method) {
      return Response.json(url.startsWith('/api/foods/search') ? [preview] : [meal])
    }
    sent.push({ url, method: init.method, body: JSON.parse(String(init.body)) })
    const next = writes.shift()
    if (next instanceof Error) throw next
    return next
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

async function editMeal() {
  render(<MealsPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Edit Porridge' }))
}

const servings = () => screen.getByRole('spinbutton', { name: 'Servings of Oats' }) as HTMLInputElement
const update = () => screen.getByRole('button', { name: /Update|Saving/ })

describe('saving an edited meal', () => {
  it.each([
    ['the server rejects it', () => Response.json({ error: 'No.' }, { status: 400 }), 'No.'],
    ['the connection drops', () => new Error('offline'), /Check your connection/],
    ['the answer names no saved meal', () => new Response('<html>'), 'Failed to update meal'],
  ])('keeps the edits when %s, then succeeds on retry', async (_label, fail, message) => {
    await editMeal()
    fireEvent.change(servings(), { target: { value: '3' } })
    writes.push(fail())
    fireEvent.click(update())

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(message)))
    expect(toast.success).not.toHaveBeenCalled()
    expect(servings().value).toBe('3')

    writes.push(Response.json({ id: 'meal-1' }))
    fireEvent.click(update())
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Meal updated'))
    expect(sent.at(-1)).toEqual({
      url: '/api/meals/meal-1',
      method: 'PUT',
      body: { name: 'Porridge', total_servings: 1, foods: [{ food_id: 'oats', servings: 3 }] },
    })
  })

  it('sends one request however often Update is clicked', async () => {
    await editMeal()
    let answer!: (res: Response) => void
    writes.push(new Promise<Response>((resolve) => (answer = resolve)))
    const button = update()
    fireEvent.click(button)
    fireEvent.click(button)

    expect(sent).toHaveLength(1)
    expect(button.textContent).toBe('Saving...')
    expect(button.closest('fieldset')?.disabled).toBe(true)
    const back = screen.getByRole('button', { name: 'Saved Meals' }) as HTMLButtonElement
    expect(back.disabled).toBe(true)
    answer(Response.json({ id: 'meal-1' }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledOnce())
  })
})

describe('adding an external search result', () => {
  async function pickPreview() {
    await editMeal()
    fireEvent.click(screen.getByRole('button', { name: 'Add Food' }))
    fireEvent.change(screen.getByPlaceholderText('Search by name or brand...'), {
      target: { value: 'kefir' },
    })
    fireEvent.click(await screen.findByRole('button', { name: /Kefir/ }))
  }

  it('reports a failed add and leaves the meal as it was', async () => {
    writes.push(Response.json({ error: 'This food preview has expired.' }, { status: 400 }))
    await pickPreview()

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('This food preview has expired.'))
    fireEvent.click(screen.getByRole('button', { name: 'Edit: Porridge' }))
    expect(screen.queryByText(/Kefir/)).toBeNull()
    expect(servings()).toBeTruthy()
  })

  it('stays on the list when the food is stored after the editor was left', async () => {
    let answer!: (res: Response) => void
    writes.push(new Promise<Response>((resolve) => (answer = resolve)))
    await pickPreview()
    fireEvent.click(screen.getByRole('button', { name: 'Saved Meals' }))
    answer(Response.json({ ...food, id: 'kefir', name: 'Kefir' }, { status: 201 }))
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(screen.getByRole('button', { name: 'Edit Porridge' })).toBeTruthy()
  })

  it('cannot save the meal while the food is still being stored', async () => {
    let answer!: (res: Response) => void
    writes.push(new Promise<Response>((resolve) => (answer = resolve)))
    await pickPreview()
    fireEvent.click(screen.getByRole('button', { name: 'Edit: Porridge' }))

    const waiting = screen.getByRole('button', { name: 'Adding food...' }) as HTMLButtonElement
    expect(waiting.disabled).toBe(true)
    answer(Response.json({ ...food, id: 'kefir', name: 'Kefir' }, { status: 201 }))
    await screen.findByText('Kefir (40 g)')
    expect((update() as HTMLButtonElement).disabled).toBe(false)
  })

  it('accepts a pick in a new editor while an abandoned one is still storing', async () => {
    writes.push(new Promise<Response>(() => {}))
    await pickPreview()
    fireEvent.click(screen.getByRole('button', { name: 'Saved Meals' }))
    fireEvent.click(screen.getByRole('button', { name: 'Edit Porridge' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add Food' }))
    fireEvent.change(screen.getByPlaceholderText('Search by name or brand...'), {
      target: { value: 'kefir' },
    })
    writes.push(Response.json({ ...food, id: 'kefir', name: 'Kefir' }, { status: 201 }))
    fireEvent.click(await screen.findByRole('button', { name: /Kefir/ }))

    await screen.findByText('Kefir (40 g)')
  })

  it.each([
    ['cannot save the meal while a manual food is being created', 'Edit: Porridge'],
    ['stays on the list when a manual food is created late', 'Saved Meals'],
  ])('%s', async (_label, breadcrumb) => {
    let answer!: (res: Response) => void
    writes.push(new Promise<Response>((resolve) => (answer = resolve)))
    await editMeal()
    fireEvent.click(screen.getByRole('button', { name: 'Add Food' }))
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Manual' }), { button: 0 })
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Jam' } })
    fireEvent.change(screen.getByLabelText('Serving Size'), { target: { value: '20 g' } })
    fireEvent.click(screen.getByRole('button', { name: /Create & Add/ }))
    fireEvent.click(screen.getByRole('button', { name: breadcrumb }))

    if (breadcrumb === 'Edit: Porridge') {
      const waiting = screen.getByRole('button', { name: 'Adding food...' }) as HTMLButtonElement
      expect(waiting.disabled).toBe(true)
    }
    answer(Response.json({ ...food, id: 'jam', name: 'Jam' }, { status: 201 }))
    await new Promise((resolve) => setTimeout(resolve, 0))

    if (breadcrumb === 'Saved Meals') {
      expect(screen.getByRole('button', { name: 'Edit Porridge' })).toBeTruthy()
    } else {
      await screen.findByText('Jam (40 g)')
    }
  })

  it('saves the food first, then the meal with its id', async () => {
    writes.push(Response.json({ ...food, id: 'kefir', name: 'Kefir' }, { status: 201 }))
    await pickPreview()
    await screen.findByText('Kefir (40 g)')

    writes.push(Response.json({ id: 'meal-1' }))
    fireEvent.click(update())
    await waitFor(() => expect(toast.success).toHaveBeenCalled())
    expect(sent[0]).toMatchObject({ url: '/api/foods/barcode', body: { catalog_token: 'signed' } })
    expect(sent[1].body).toMatchObject({
      foods: [
        { food_id: 'oats', servings: 1 },
        { food_id: 'kefir', servings: 1 },
      ],
    })
  })
})

describe('creating a meal', () => {
  it('reuses one id when the save is retried', async () => {
    render(<MealsPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'New Meal' }))
    fireEvent.change(screen.getByLabelText('Meal Name'), { target: { value: 'Soup' } })
    writes.push(new Error('offline'), Response.json({ id: 'x' }, { status: 201 }))

    fireEvent.click(screen.getByRole('button', { name: 'Create' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: 'Create' }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Meal created'))

    const ids = sent.map((s) => (s.body as { id: string }).id)
    expect(ids[0]).toMatch(/^[0-9a-f-]{36}$/)
    expect(ids[1]).toBe(ids[0])
  })
})
