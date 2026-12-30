import { type NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { requireEnv } from '@/lib/env'

function isMobileUA(ua: string | null): boolean {
  if (!ua) return false
  return /android|iphone|ipad|ipod|mobile|webos/i.test(ua)
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  let response = NextResponse.next()

  // Snapshot original cookie values so we only write Set-Cookie headers when
  // a value actually changed. Without this guard @supabase/ssr re-serialises
  // session cookies on every request, and the spurious Set-Cookie headers can
  // cause Next.js to hard-navigate, remounting client components.
  const originalCookies = new Map(
    request.cookies.getAll().map((c) => [c.name, c.value]),
  )

  // Create Supabase client to refresh session cookies
  const supabase = createServerClient(
    requireEnv('SUPABASE_URL'),
    requireEnv('SUPABASE_PUBLISHABLE_KEY'),
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value)
          }
          // Rebuilt so that this request's render reads the refreshed session too
          const previous = response.cookies.getAll()
          response = NextResponse.next({ request })
          for (const cookie of previous) response.cookies.set(cookie)
          for (const { name, value, options } of cookiesToSet) {
            if (originalCookies.get(name) !== value) {
              response.cookies.set(name, value, options)
            }
          }
        },
      },
    },
  )

  // Refresh session if it exists
  const {
    data: { user },
  } = await supabase.auth.getUser()

  // A redirect is a new response: carry over a refreshed session, or it is lost
  function redirectTo(path: string) {
    const redirect = NextResponse.redirect(new URL(path, request.url))
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie)
    return redirect
  }

  // Only handle routing for the root path
  if (pathname === '/') {
    const ua = request.headers.get('user-agent')
    const hasDeviceToken = request.cookies.get('device-token')?.value

    if (isMobileUA(ua)) {
      const target = hasDeviceToken ? '/home' : '/link'
      return redirectTo(target)
    }

    // Desktop
    const target = user ? '/settings' : '/landing'
    return redirectTo(target)
  }

  return response
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon\\.svg|icon-.*\\.png|brand/|api/).*)'],
}
