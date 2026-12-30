'use client'

import { useRef } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '@/components/ui/drawer'
import { useMediaQuery } from '@/hooks/use-media-query'

export const WIDE_QUERY = '(min-width: 768px)'

interface ResponsivePanelProps {
  title: string
  description?: string
  children: React.ReactNode
  footer?: React.ReactNode
  /** The control that opens the panel. Omit it to control `open` yourself. */
  trigger?: React.ReactNode
  open?: boolean
  onOpenChange?: (open: boolean) => void
}

/** A bottom sheet on phones and a side panel from 768px, with the same content. */
export function ResponsivePanel({ title, description, children, footer, trigger, open, onOpenChange }: ResponsivePanelProps) {
  const wide = useMediaQuery(WIDE_QUERY)
  const openerRef = useRef<HTMLElement | null>(null)

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      direction={wide ? 'right' : 'bottom'}
      // Dragging a desktop panel would fight text selection.
      handleOnly={wide}
      // vaul leaves focus behind the panel unless asked.
      autoFocus
    >
      {trigger && <DrawerTrigger asChild>{trigger}</DrawerTrigger>}
      <DrawerContent
        className="pr-[var(--safe-area-right)] pb-[var(--safe-area-bottom)] data-[vaul-drawer-direction=bottom]:pl-[var(--safe-area-left)] data-[vaul-drawer-direction=right]:pt-[var(--safe-area-top)]"
        {...(description ? {} : { 'aria-describedby': undefined })}
        onOpenAutoFocus={() => {
          openerRef.current = document.activeElement as HTMLElement | null
        }}
        onCloseAutoFocus={(event) => {
          // With a trigger the dialog returns focus itself.
          if (trigger) return
          event.preventDefault()
          openerRef.current?.focus()
        }}
      >
        <DrawerHeader className="flex-row items-start justify-between gap-2 text-left group-data-[vaul-drawer-direction=bottom]/drawer-content:text-left">
          <div className="min-w-0 space-y-1">
            <DrawerTitle className="break-words">{title}</DrawerTitle>
            {description && <DrawerDescription className="break-words">{description}</DrawerDescription>}
          </div>
          <DrawerClose asChild>
            <Button variant="ghost" size="icon" aria-label="Close">
              <X aria-hidden="true" />
            </Button>
          </DrawerClose>
        </DrawerHeader>
        <div className={footer ? 'px-4' : 'px-4 pb-4'}>{children}</div>
        {footer && <DrawerFooter>{footer}</DrawerFooter>}
      </DrawerContent>
    </Drawer>
  )
}
