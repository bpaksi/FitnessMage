'use client'

import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'

interface EmptyStateProps {
  icon: React.ReactNode
  message: string
  ctaLabel?: string
  ctaHref?: string
}

export function EmptyState({ icon, message, ctaLabel, ctaHref }: EmptyStateProps) {
  const router = useRouter()

  return (
    <div className="flex flex-col items-center justify-center py-12 text-center">
      <div className="mb-3 text-muted-foreground" aria-hidden="true">
        {icon}
      </div>
      <p className="mb-4 text-sm text-muted-foreground">{message}</p>
      {ctaLabel && ctaHref && (
        <Button
          onClick={() => router.push(ctaHref)}
          className="bg-primary text-primary-foreground hover:bg-primary/90"
        >
          {ctaLabel}
        </Button>
      )}
    </div>
  )
}
