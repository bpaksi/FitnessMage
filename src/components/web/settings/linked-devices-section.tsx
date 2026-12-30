'use client'

import { Smartphone, Tablet } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { QrLinkDialog } from '@/components/web/qr-link-dialog'

interface DeviceToken {
  id: string
  device_name: string
  device_type: string | null
  created_at: string
  last_active_at: string
  revoked: boolean
}

interface LinkedDevicesSectionProps {
  devices: DeviceToken[]
  qrOpen: boolean
  onQrOpenChange: (open: boolean) => void
  onRevoke: (id: string) => void
  onDelete: (id: string) => void
  onDeviceLinked: () => void
}

export function LinkedDevicesSection({
  devices,
  qrOpen,
  onQrOpenChange,
  onRevoke,
  onDelete,
  onDeviceLinked,
}: LinkedDevicesSectionProps) {
  return (
    <>
      <Card className="border-border bg-card">
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base text-foreground">Linked Devices</CardTitle>
          {devices.length > 0 && (
            <Button
              onClick={() => onQrOpenChange(true)}
              className="bg-primary text-primary-foreground hover:bg-primary/90"
            >
              Link New Device
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {devices.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-6">
              <Smartphone className="h-10 w-10 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">No linked devices</p>
              <Button
                onClick={() => onQrOpenChange(true)}
                className="bg-primary text-primary-foreground hover:bg-primary/90"
              >
                Link a Device
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              {devices.map((device) => {
                const DeviceIcon = device.device_type === 'tablet' ? Tablet : Smartphone
                return (
                  <div
                    key={device.id}
                    className="flex items-center justify-between rounded-md border border-border p-3"
                  >
                    <div className="flex items-center gap-3">
                      <DeviceIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <div>
                        <p className="text-sm text-foreground">{device.device_name}</p>
                        <p className="text-xs text-muted-foreground">
                          Last active: {new Date(device.last_active_at).toLocaleDateString()}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {device.revoked ? (
                        <Badge variant="secondary" className="bg-secondary text-muted-foreground">
                          Revoked
                        </Badge>
                      ) : (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => onRevoke(device.id)}
                          className="border-border text-muted-foreground hover:bg-secondary"
                        >
                          Revoke
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => onDelete(device.id)}
                        className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                      >
                        Remove
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>
      <QrLinkDialog
        open={qrOpen}
        onOpenChange={onQrOpenChange}
        trigger={null}
        onDeviceLinked={onDeviceLinked}
      />
    </>
  )
}
