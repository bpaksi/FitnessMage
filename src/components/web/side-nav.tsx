'use client'

import Image from 'next/image'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { BarChart3, BookOpen, UtensilsCrossed, Smartphone, Settings, ArrowLeft } from 'lucide-react'

const NAV_ITEMS = [
  { href: '/foods', label: 'Foods', icon: BookOpen },
  { href: '/meals', label: 'Meals', icon: UtensilsCrossed },
  { href: '/reports', label: 'Reports', icon: BarChart3 },
  { href: '/devices', label: 'Devices', icon: Smartphone },
  { href: '/settings', label: 'Settings', icon: Settings },
] as const

const SETTINGS_SECTIONS = [
  { section: 'daily-goals', label: 'Daily Goals' },
  { section: 'preferences', label: 'Meal Settings' },
  { section: 'data', label: 'Data Management' },
] as const

const REPORTS_SECTIONS = [
  { section: 'overview', label: 'Overview' },
  { section: 'nutrients', label: 'Nutrients' },
] as const

export function SideNav() {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const onSettings = pathname.startsWith('/settings')
  const onReports = pathname.startsWith('/reports')
  const activeSection = searchParams.get('section') ?? (onSettings ? 'daily-goals' : 'overview')

  return (
    <aside className="flex w-56 shrink-0 flex-col border-r border-border bg-background">
      {/* Logo */}
      <div className="px-5 py-5">
        <Link href="/foods" className="text-lg font-light tracking-tight text-foreground">
          Fitness<span className="font-medium text-primary"> Mage</span>
        </Link>
      </div>

      {/* Navigation */}
      <nav className="flex flex-1 flex-col gap-1 px-3">
        {onSettings ? (
          <>
            <Link
              href="/foods"
              className="mb-2 flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-card/50"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </Link>
            {SETTINGS_SECTIONS.map(({ section, label }) => (
              <Link
                key={section}
                href={`/settings?section=${section}`}
                className={`rounded-md px-3 py-2 text-sm font-medium ${
                  activeSection === section
                    ? 'bg-primary/10 text-primary'
                    : 'text-muted-foreground hover:bg-card/50'
                }`}
              >
                {label}
              </Link>
            ))}
          </>
        ) : onReports ? (
          <>
            <Link
              href="/foods"
              className="mb-2 flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-card/50"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </Link>
            {REPORTS_SECTIONS.map(({ section, label }) => (
              <Link
                key={section}
                href={`/reports?section=${section}`}
                className={`rounded-md px-3 py-2 text-sm font-medium ${
                  activeSection === section
                    ? 'bg-primary/10 text-primary'
                    : 'text-muted-foreground hover:bg-card/50'
                }`}
              >
                {label}
              </Link>
            ))}
          </>
        ) : (
          NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const isActive = pathname.startsWith(href)
            return (
              <Link
                key={href}
                href={href}
                className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium ${
                  isActive
                    ? 'bg-card text-foreground'
                    : 'text-muted-foreground hover:bg-card/50'
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </Link>
            )
          })
        )}

        {/* Logo */}
        <div className="mt-6 flex justify-center">
          <Image src="/logo-white.png" alt="FitnessMage" width={120} height={120} className="opacity-40" />
        </div>
      </nav>

      {/* Sign Out */}
      <div className="border-t border-border px-3 py-4">
        <form action="/api/auth/signout" method="post">
          <button
            type="submit"
            className="w-full rounded-md px-3 py-2 text-left text-sm text-muted-foreground hover:bg-card/50 hover:text-muted-foreground"
          >
            Sign Out
          </button>
        </form>
      </div>

    </aside>
  )
}
