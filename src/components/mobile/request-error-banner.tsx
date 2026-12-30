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
      className={`flex items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-foreground ${className}`}
    >
      <div className="flex min-w-0 items-start gap-2">
        <AlertCircle size={16} className="mt-0.5 shrink-0 text-destructive" />
        <p className="text-xs leading-relaxed text-foreground">{message}</p>
      </div>
      {onRetry && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={retrying}
          onClick={onRetry}
          className="shrink-0 border-destructive/50 bg-transparent px-2.5 text-xs text-foreground hover:bg-destructive/20"
        >
          <RefreshCw size={12} className={retrying ? 'mr-1 animate-spin' : 'mr-1'} />
          Retry
        </Button>
      )}
    </div>
  )
}
