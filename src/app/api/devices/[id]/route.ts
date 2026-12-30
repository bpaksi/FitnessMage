import { resolveUser } from '@/lib/auth/resolve-user'
import { NotFoundError, mapPostgrestError } from '@/lib/api/errors'
import { handleApiError, ok } from '@/lib/api/response'

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { userId, supabase } = await resolveUser(request)
    const { id } = await params

    const { data, error: dbError } = await supabase
      .from('device_tokens')
      .update({ revoked: true })
      .eq('id', id)
      .eq('user_id', userId)
      .select()
      .maybeSingle()

    if (dbError) {
      throw mapPostgrestError(dbError, {
        notFoundMessage: 'Device not found.',
        fallbackMessage: 'Unable to revoke device right now.',
      })
    }
    if (!data) {
      throw new NotFoundError('Device not found.')
    }
    return ok(data)
  } catch (err) {
    return handleApiError(err)
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { userId, supabase } = await resolveUser(request)
    const { id } = await params

    const { data, error: dbError } = await supabase
      .from('device_tokens')
      .delete()
      .eq('id', id)
      .eq('user_id', userId)
      .select('id')
      .maybeSingle()

    if (dbError) {
      throw mapPostgrestError(dbError, {
        notFoundMessage: 'Device not found.',
        fallbackMessage: 'Unable to remove device right now.',
      })
    }
    if (!data) {
      throw new NotFoundError('Device not found.')
    }
    return ok({ deleted: true })
  } catch (err) {
    return handleApiError(err)
  }
}
