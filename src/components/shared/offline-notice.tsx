import { WifiOff } from 'lucide-react'

export function OfflineNotice({
  message = 'You are offline. What you see may be out of date, and changes cannot be saved yet.',
}: {
  message?: string
}) {
  return (
    <div role="status" className="flex items-start gap-2 rounded-lg border border-warning/50 bg-card px-3 py-2.5">
      <WifiOff aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
      <p className="text-xs leading-relaxed text-foreground">{message}</p>
    </div>
  )
}
