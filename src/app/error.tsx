'use client'

import { Button } from '@/components/ui/button'

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <div className="flex min-h-svh flex-col items-center justify-center bg-background px-4">
      <span className="mb-4 text-4xl">⚠️</span>
      <h2 className="mb-2 text-lg font-medium text-foreground">Something went wrong</h2>
      <p className="mb-6 text-center text-sm text-muted-foreground">
        {error.message || 'An unexpected error occurred'}
      </p>
      <Button onClick={reset} className="bg-primary text-primary-foreground hover:bg-primary/90">
        Try Again
      </Button>
    </div>
  )
}
