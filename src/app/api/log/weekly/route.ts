import { resolveUser } from '@/lib/auth/resolve-user'
import { ValidationError, mapPostgrestError } from '@/lib/api/errors'
import { handleApiError, ok } from '@/lib/api/response'
import { getWeekDates, isValidCalendarDate } from '@/lib/utils/calendar-date'

export async function GET(request: Request) {
  try {
    const { userId, supabase } = await resolveUser(request)
    const { searchParams } = new URL(request.url)
    const weekOf = searchParams.get('weekOf')

    if (!weekOf) throw new ValidationError('weekOf is required.')
    if (!isValidCalendarDate(weekOf)) {
      throw new ValidationError('Invalid weekOf format, expected YYYY-MM-DD.')
    }

    // Get user settings for week_start_day and goals
    const { data: settings, error: settingsError } = await supabase
      .from('user_settings')
      .select('week_start_day, goals')
      .eq('user_id', userId)
      .maybeSingle()

    if (settingsError) {
      throw mapPostgrestError(settingsError, {
        fallbackMessage: 'Unable to load weekly summary right now.',
      })
    }

    const weekStartDay = settings?.week_start_day || 'monday'
    const defaults = { calories: 2000, protein: 150, carbs: 200, fat: 65, water: 8 }
    const goals = settings?.goals
      ? { ...defaults, ...(settings.goals as Record<string, number>) }
      : defaults
    const dates = getWeekDates(weekOf, weekStartDay)

    // Get all logs for the week (include food name for water detection)
    const { data: entries, error: dbError } = await supabase
      .from('daily_log')
      .select('date, calories, protein, carbs, fat, servings, food_id, food:foods(name)')
      .eq('user_id', userId)
      .gte('date', dates[0])
      .lte('date', dates[6])

    if (dbError) {
      throw mapPostgrestError(dbError, {
        fallbackMessage: 'Unable to load weekly summary right now.',
      })
    }

    // Aggregate by date
    const dayTotals = new Map<string, { calories: number; protein: number; carbs: number; fat: number; water: number }>()
    for (const entry of entries || []) {
      const existing = dayTotals.get(entry.date) || { calories: 0, protein: 0, carbs: 0, fat: 0, water: 0 }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const isWater = entry.food_id && (entry.food as any)?.name === 'Water'
      dayTotals.set(entry.date, {
        calories: existing.calories + Number(entry.calories),
        protein: existing.protein + Number(entry.protein),
        carbs: existing.carbs + Number(entry.carbs),
        fat: existing.fat + Number(entry.fat),
        water: existing.water + (isWater ? Number(entry.servings) : 0),
      })
    }

    const days = dates.map((date) => ({
      date,
      totals: dayTotals.get(date) || null,
    }))

    return ok({ dates, days, goals })
  } catch (err) {
    return handleApiError(err)
  }
}
