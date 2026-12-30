'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import { Pill } from 'lucide-react'
import { apiClient } from '@/lib/mobile/api-client'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { FoodDetailCard } from './food-detail-card'
import type { Food } from '@/lib/types/food'

const QrScanner = dynamic(
  () =>
    import('@/components/mobile/qr-scanner').then((mod) => ({ default: mod.QrScanner })).catch(() => ({
      default: ({ onError }: { onError?: (e: string) => void }) => {
        onError?.('Failed to load camera. Please refresh and try again.')
        return null
      },
    })),
  { ssr: false, loading: () => <div className="flex items-center justify-center bg-black text-sm text-muted-foreground" style={{ height: '60svh' }}>Starting camera...</div> },
)

interface DSLDCandidate {
  id: string
  score: number
  fullName: string
  brandName: string
}

interface DSLDSelectionResponse {
  needs_dsld_selection: true
  barcode: string
  off_name: string | null
  off_brand: string | null
  dsld_candidates: DSLDCandidate[]
}

function isDSLDSelection(data: unknown): data is DSLDSelectionResponse {
  return typeof data === 'object' && data !== null && 'needs_dsld_selection' in data
}

interface ScanTabProps {
  onAddFood: (food: Food, servings?: number) => void
  onManualEntry: (barcode?: string) => void
  onCancel: () => void
}

export function ScanTab({ onAddFood, onManualEntry, onCancel }: ScanTabProps) {
  const [scannedFood, setScannedFood] = useState<Food | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [timedOut, setTimedOut] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const [manualBarcode, setManualBarcode] = useState('')
  const [lastScannedCode, setLastScannedCode] = useState('')
  const [dsldSelection, setDsldSelection] = useState<DSLDSelectionResponse | null>(null)
  const [selectingId, setSelectingId] = useState<string | null>(null)

  async function lookupBarcode(code: string) {
    if (code === lastScannedCode) return
    setLastScannedCode(code)
    setLoading(true)
    setError('')
    setScannedFood(null)
    setDsldSelection(null)

    try {
      const data = await apiClient<Food | DSLDSelectionResponse>(`/api/foods/barcode?code=${encodeURIComponent(code)}`)
      if (isDSLDSelection(data)) {
        setDsldSelection(data)
      } else {
        setScannedFood(data)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Product not found')
    } finally {
      setLoading(false)
    }
  }

  async function selectCandidate(dsldId: string) {
    if (!dsldSelection) return
    setSelectingId(dsldId)

    try {
      const food = await apiClient<Food>(
        `/api/foods/barcode?code=${encodeURIComponent(dsldSelection.barcode)}&dsld_id=${encodeURIComponent(dsldId)}`,
      )
      setScannedFood(food)
      setDsldSelection(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load supplement data')
      setDsldSelection(null)
    } finally {
      setSelectingId(null)
    }
  }

  if (scannedFood) {
    return (
      <FoodDetailCard
        food={scannedFood}
        onAdd={(food, servings) => onAddFood(food, servings)}
        onCancel={() => {
          setScannedFood(null)
          setLastScannedCode('')
        }}
      />
    )
  }

  if (dsldSelection) {
    return (
      <div className="rounded-lg border border-border bg-card p-4">
        <div className="flex items-center gap-2">
          <Pill size={16} className="shrink-0 text-supplement" />
          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground">Select supplement</p>
            <p className="text-xs text-muted-foreground">{dsldSelection.off_name}</p>
          </div>
        </div>

        <div className="mt-3 space-y-1.5">
          {dsldSelection.dsld_candidates.map((c) => (
            <button
              key={c.id}
              onClick={() => selectCandidate(c.id)}
              disabled={selectingId !== null}
              className="w-full rounded-md border border-border p-3 text-left transition-colors active:bg-secondary disabled:opacity-50"
            >
              <p className="text-sm text-foreground">{c.fullName}</p>
              <p className="text-xs text-muted-foreground">{c.brandName}</p>
              {selectingId === c.id && (
                <div className="mt-1.5 flex items-center gap-1.5">
                  <div className="h-3 w-3 animate-spin rounded-full border border-primary border-t-transparent" />
                  <span className="text-xs text-muted-foreground">Loading...</span>
                </div>
              )}
            </button>
          ))}
        </div>

        <div className="mt-3 flex gap-2">
          <Button
            variant="outline"
            onClick={() => {
              setDsldSelection(null)
              setLastScannedCode('')
            }}
            className="flex-1 border-border text-muted-foreground"
          >
            Scan again
          </Button>
          <Button
            onClick={() => onManualEntry(dsldSelection.barcode)}
            className="flex-1 bg-primary text-primary-foreground hover:bg-primary/90"
          >
            Enter manually
          </Button>
        </div>
      </div>
    )
  }

  if (error || timedOut) {
    const title = error ? 'Product not found' : 'No barcode detected'
    const subtitle = error
      ? 'We couldn\u0027t find this product in our database'
      : 'Try holding the camera steady with the barcode inside the rectangle'

    return (
      <div className="rounded-lg border border-border bg-card p-4">
        <div className="flex flex-col items-center py-4">
          <svg xmlns="http://www.w3.org/2000/svg" className="h-10 w-10 text-muted-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z" />
          </svg>
          <p className="mt-3 text-sm font-medium text-foreground">{title}</p>
          {lastScannedCode && (
            <p className="mt-1.5 rounded bg-background px-2.5 py-1 font-mono text-xs text-muted-foreground tabular-nums">
              {lastScannedCode}
            </p>
          )}
          <p className="mt-1 text-center text-xs text-muted-foreground">{subtitle}</p>
        </div>

        <div className="mt-2 flex gap-2">
          <Button
            variant="outline"
            onClick={() => {
              setError('')
              setTimedOut(false)
              setLastScannedCode('')
            }}
            className="flex-1 border-border text-muted-foreground"
          >
            Try again
          </Button>
          <Button
            onClick={() => onManualEntry(lastScannedCode || undefined)}
            className="flex-1 bg-primary text-primary-foreground hover:bg-primary/90"
          >
            Enter manually
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {cameraError ? (
        <div className="rounded-lg border border-border bg-card p-6 text-center">
          <p className="mb-3 text-sm text-muted-foreground">{cameraError}</p>
          <div className="flex gap-2">
            <Input
              placeholder="Enter barcode"
              value={manualBarcode}
              onChange={(e) => setManualBarcode(e.target.value)}
              className="border-border bg-background text-foreground"
            />
            <Button
              onClick={() => lookupBarcode(manualBarcode)}
              disabled={!manualBarcode}
              className="bg-primary text-primary-foreground"
            >
              Look Up
            </Button>
          </div>
          <button
            onClick={onCancel}
            className="mt-3 text-sm text-muted-foreground hover:text-muted-foreground"
          >
            Cancel
          </button>
        </div>
      ) : (
        <>
          <QrScanner
            onScan={lookupBarcode}
            onError={(err) => setCameraError(err)}
            onTimeout={() => setTimedOut(true)}
          />
          <button
            onClick={onCancel}
            className="block w-full text-center text-sm text-muted-foreground hover:text-muted-foreground"
          >
            Cancel
          </button>
        </>
      )}

      {loading && (
        <div className="flex items-center justify-center py-4">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        </div>
      )}
    </div>
  )
}
