'use client'

import { AlertCircle, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'

interface RequestErrorBannerProps {
  message: string
  onRetry?: () => void
  retrying?: boolean
  className?: string
}

export function RequestErrorBanner({
  message,
  onRetry,
  retrying = false,
  className = '',
}: RequestErrorBannerProps) {
  return (
    <div
      role="alert"
      className={`flex items-center justify-between gap-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-sm text-red-200 ${className}`}
    >
      <div className="flex min-w-0 items-start gap-2">
        <AlertCircle size={16} className="mt-0.5 shrink-0 text-red-400" />
        <p className="text-xs leading-relaxed text-red-200">{message}</p>
      </div>
      {onRetry && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={retrying}
          onClick={onRetry}
          className="h-7 shrink-0 border-red-500/40 bg-transparent px-2.5 text-xs text-red-100 hover:bg-red-500/20"
        >
          <RefreshCw size={12} className={retrying ? 'mr-1 animate-spin' : 'mr-1'} />
          Retry
        </Button>
      )}
    </div>
  )
}
