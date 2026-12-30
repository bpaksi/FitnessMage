'use client'

import { Button } from '@/components/ui/button'
import { getUserErrorMessage } from '@/lib/mobile/api-client'

export default function MobileError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <div className="flex min-h-svh flex-col items-center justify-center bg-[#020817] px-6">
      <span className="mb-4 text-4xl">🧙</span>
      <h2 className="mb-2 text-lg font-medium text-[#f8fafc]">Something went wrong</h2>
      <p className="mb-6 text-center text-sm text-[#64748b]">
        {getUserErrorMessage(error, 'An unexpected error occurred. Please try again.')}
      </p>
      <Button onClick={reset} className="bg-[#3b82f6] text-white hover:bg-[#2563eb]">
        Try Again
      </Button>
    </div>
  )
}
