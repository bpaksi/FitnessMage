'use client'

import { Smartphone } from 'lucide-react'
import { QrLinkDialog } from '@/components/web/qr-link-dialog'
import { Button } from '@/components/ui/button'

export function NoDevicesBanner() {
  return (
    <div className="mb-6 flex items-center justify-between rounded-lg border border-border bg-card px-4 py-3">
      <div className="flex items-center gap-3">
        <Smartphone className="h-5 w-5 text-primary" />
        <p className="text-sm text-muted-foreground">
          No linked devices.{' '}
          <span className="text-muted-foreground">Link your phone to log meals on the go.</span>
        </p>
      </div>
      <QrLinkDialog
        trigger={
          <Button className="shrink-0 bg-primary text-sm font-medium text-primary-foreground hover:bg-primary/90">
            Link a Device
          </Button>
        }
      />
    </div>
  )
}
