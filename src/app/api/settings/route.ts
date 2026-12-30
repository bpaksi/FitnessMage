import { resolveUser } from '@/lib/auth/resolve-user'
import { NotFoundError, mapPostgrestError, parseJsonObject } from '@/lib/api/errors'
import { handleApiError, ok } from '@/lib/api/response'
import type { Database } from '@/lib/supabase'

type UserSettingsUpdate = Database['public']['Tables']['user_settings']['Update']

export async function GET(request: Request) {
  try {
    const { userId, supabase } = await resolveUser(request)

    const { data, error: dbError } = await supabase
      .from('user_settings')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle()

    if (dbError) {
      throw mapPostgrestError(dbError, {
        notFoundMessage: 'Settings not found.',
        fallbackMessage: 'Unable to load settings right now.',
      })
    }
    if (!data) {
      throw new NotFoundError('Settings not found.')
    }
    return ok(data)
  } catch (err) {
    return handleApiError(err)
  }
}

export async function PUT(request: Request) {
  try {
    const { userId, supabase } = await resolveUser(request)
    const body = await parseJsonObject(request)

    const { data, error: dbError } = await supabase
      .from('user_settings')
      .update({
        goals: body.goals as UserSettingsUpdate['goals'],
        week_start_day: body.week_start_day as UserSettingsUpdate['week_start_day'],
        units: body.units as UserSettingsUpdate['units'],
        meal_time_boundaries:
          body.meal_time_boundaries as UserSettingsUpdate['meal_time_boundaries'],
      })
      .eq('user_id', userId)
      .select()
      .maybeSingle()

    if (dbError) {
      throw mapPostgrestError(dbError, {
        notFoundMessage: 'Settings not found.',
        fallbackMessage: 'Unable to save settings right now.',
      })
    }
    if (!data) {
      throw new NotFoundError('Settings not found.')
    }
    return ok(data)
  } catch (err) {
    return handleApiError(err)
  }
}
