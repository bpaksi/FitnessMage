import Link from 'next/link'
import { BookOpen, CalendarDays, ClipboardList, Plus, Settings, type LucideIcon } from 'lucide-react'
import { BrandWordmark } from '@/components/brand-wordmark'
import { cn } from '@/lib/utils'

export interface AppNavItem {
  href: string
  label: string
  icon: LucideIcon
}

/** The 2.0 destinations (D1). Their routes arrive with #24. */
export const APP_NAV_ITEMS: AppNavItem[] = [
  { href: '/today', label: 'Today', icon: ClipboardList },
  { href: '/log', label: 'Log', icon: Plus },
  { href: '/week', label: 'Week', icon: CalendarDays },
  { href: '/library', label: 'Library', icon: BookOpen },
  { href: '/settings', label: 'Settings', icon: Settings },
]

interface AppShellProps {
  pathname: string
  children: React.ReactNode
  items?: AppNavItem[]
}

/** Bottom navigation on phones and a sidebar from 768px. */
export function AppShell({ pathname, children, items = APP_NAV_ITEMS }: AppShellProps) {
  return (
    <div className="min-h-svh bg-background md:flex">
      <a
        href="#app-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-[calc(var(--safe-area-top)+0.5rem)] focus:left-[calc(var(--safe-area-left)+0.5rem)] focus:z-50 focus:flex focus:min-h-11 focus:items-center focus:rounded-md focus:bg-card focus:px-4"
      >
        Skip to content
      </a>
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background pb-[var(--safe-area-bottom)] pl-[var(--safe-area-left)] pr-[var(--safe-area-right)] md:sticky md:top-0 md:bottom-auto md:flex md:h-svh md:w-[calc(14rem+var(--safe-area-left))] md:shrink-0 md:flex-col md:overflow-y-auto md:border-t-0 md:border-r md:pt-[var(--safe-area-top)] md:pr-0"
      >
        <div className="hidden px-5 py-5 md:block">
          <BrandWordmark width={160} />
        </div>
        <ul className="flex px-1 py-1 md:flex-col md:gap-1 md:px-3">
          {items.map(({ href, label, icon: Icon }) => {
            const current = pathname === href || pathname.startsWith(`${href}/`)
            return (
              <li key={href} className="min-w-0 flex-1 md:flex-none">
                <Link
                  href={href}
                  aria-current={current ? 'page' : undefined}
                  className={cn(
                    'flex min-h-touch flex-col items-center justify-center gap-0.5 rounded-md text-xs font-medium md:flex-row md:justify-start md:gap-3 md:px-3 md:text-sm',
                    current
                      ? 'text-primary underline underline-offset-4 md:bg-card'
                      : 'text-muted-foreground hover:bg-card/50'
                  )}
                >
                  <Icon aria-hidden="true" className="size-5" />
                  {label}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>
      <main
        id="app-main"
        tabIndex={-1}
        className="min-w-0 flex-1 px-4 pt-[calc(var(--safe-area-top)+1rem)] pr-[calc(var(--safe-area-right)+1rem)] pb-[calc(var(--safe-area-bottom)+5rem)] pl-[calc(var(--safe-area-left)+1rem)] md:pb-[calc(var(--safe-area-bottom)+1rem)] md:pl-4 [&_*]:scroll-mb-24 md:[&_*]:scroll-mb-4"
      >
        {children}
      </main>
    </div>
  )
}
