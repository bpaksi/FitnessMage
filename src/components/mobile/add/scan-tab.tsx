'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import { Pill } from 'lucide-react'
import {
  ApiClientError,
  apiClient,
  getUserErrorMessage,
  isAuthLossError,
} from '@/lib/mobile/api-client'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { RequestErrorBanner } from '@/components/mobile/request-error-banner'
import type { SheetActionResult } from '@/components/mobile/track/edit-entry-sheet'
import { FoodDetailCard } from './food-detail-card'
import type { Food } from '@/lib/types/food'
import type { MealType } from '@/lib/types/log'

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
  saved_food?: Food | null
}

function isDSLDSelection(data: unknown): data is DSLDSelectionResponse {
  return typeof data === 'object' && data !== null && 'needs_dsld_selection' in data
}

interface ScanTabProps {
  targetDate: string
  mealType: MealType
  onAddFood: (
    food: Food,
    servings?: number,
    idempotencyKey?: string,
  ) => Promise<SheetActionResult>
  onManualEntry: (barcode?: string) => void
  onCancel: () => void
}

export function ScanTab({ targetDate, mealType, onAddFood, onManualEntry, onCancel }: ScanTabProps) {
  const [scannedFood, setScannedFood] = useState<Food | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<{ message: string; isNotFound: boolean } | null>(null)
  const [candidateError, setCandidateError] = useState<string | null>(null)
  const [lastCandidateId, setLastCandidateId] = useState<string | null>(null)
  const [timedOut, setTimedOut] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const [manualBarcode, setManualBarcode] = useState('')
  const [lastScannedCode, setLastScannedCode] = useState('')
  const [dsldSelection, setDsldSelection] = useState<DSLDSelectionResponse | null>(null)
  const [selectingId, setSelectingId] = useState<string | null>(null)

  async function lookupBarcode(code: string, options?: { force?: boolean }) {
    if (!options?.force && code === lastScannedCode) return
    setLastScannedCode(code)
    setLoading(true)
    setError(null)
    setCandidateError(null)
    setScannedFood(null)
    setDsldSelection(null)

    try {
      const data = await apiClient<Food | DSLDSelectionResponse>(
        `/api/foods/barcode?code=${encodeURIComponent(code)}`,
      )
      if (isDSLDSelection(data)) {
        setDsldSelection(data)
      } else {
        setScannedFood(data)
      }
    } catch (err) {
      if (isAuthLossError(err)) return
      const isNotFound = err instanceof ApiClientError && err.kind === 'not_found'
      setError({
        isNotFound,
        message: getUserErrorMessage(
          err,
          isNotFound
            ? "We couldn't find this product in our database."
            : 'Unable to look up barcode right now. Please try again.',
        ),
      })
    } finally {
      setLoading(false)
    }
  }

  async function selectCandidate(dsldId: string) {
    if (!dsldSelection) return
    setSelectingId(dsldId)
    setLastCandidateId(dsldId)
    setCandidateError(null)

    try {
      const food = await apiClient<Food>(
        `/api/foods/barcode?code=${encodeURIComponent(dsldSelection.barcode)}&dsld_id=${encodeURIComponent(dsldId)}`,
      )
      setScannedFood(food)
      setDsldSelection(null)
    } catch (err) {
      if (isAuthLossError(err)) return
      setCandidateError(
        getUserErrorMessage(err, 'Unable to load supplement details. Please try again.'),
      )
    } finally {
      setSelectingId(null)
    }
  }

  if (scannedFood) {
    return (
      <FoodDetailCard
        food={scannedFood}
        targetDate={targetDate}
        mealType={mealType}
        onAdd={(food, servings, idempotencyKey) => onAddFood(food, servings, idempotencyKey)}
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

        {candidateError && (
          <RequestErrorBanner
            message={candidateError}
            onRetry={lastCandidateId ? () => void selectCandidate(lastCandidateId) : undefined}
            retrying={selectingId !== null}
            className="mt-3"
          />
        )}

        <div className="mt-3 space-y-1.5">
          {dsldSelection.dsld_candidates.map((c) => (
            <button
              key={c.id}
              onClick={() => void selectCandidate(c.id)}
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

        {dsldSelection.saved_food && (
          <Button
            variant="outline"
            disabled={selectingId !== null}
            onClick={() => {
              setScannedFood(dsldSelection.saved_food!)
              setDsldSelection(null)
            }}
            className="mt-3 w-full text-muted-foreground"
          >
            Keep my saved food
          </Button>
        )}

        <div className="mt-3 flex gap-2">
          <Button
            variant="outline"
            onClick={() => {
              setDsldSelection(null)
              setCandidateError(null)
              setLastScannedCode('')
            }}
            className="flex-1 text-muted-foreground"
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
    const isLookupFailure = Boolean(error && !error.isNotFound)
    const title = error
      ? error.isNotFound
        ? 'Product not found'
        : 'Lookup failed'
      : 'No barcode detected'
    const subtitle = error
      ? error.isNotFound
        ? "We couldn't find this product in our database"
        : error.message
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
          {isLookupFailure && lastScannedCode ? (
            <Button
              variant="outline"
              onClick={() => void lookupBarcode(lastScannedCode, { force: true })}
              disabled={loading}
              className="flex-1 text-foreground"
            >
              {loading ? 'Retrying...' : 'Retry'}
            </Button>
          ) : (
            <Button
              variant="outline"
              onClick={() => {
                setError(null)
                setTimedOut(false)
                setLastScannedCode('')
              }}
              className="flex-1 text-muted-foreground"
            >
              Try again
            </Button>
          )}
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
              className="bg-background text-foreground"
            />
            <Button
              onClick={() => void lookupBarcode(manualBarcode)}
              disabled={!manualBarcode}
              className="bg-primary text-primary-foreground"
            >
              Look Up
            </Button>
          </div>
          <button
            onClick={onCancel}
            className="mt-3 min-h-11 px-4 text-sm text-muted-foreground hover:text-foreground"
          >
            Cancel
          </button>
        </div>
      ) : (
        <>
          <QrScanner
            onScan={(code) => void lookupBarcode(code)}
            onError={(err) => setCameraError(err)}
            onTimeout={() => setTimedOut(true)}
          />
          <button
            onClick={onCancel}
            className="block min-h-11 w-full text-center text-sm text-muted-foreground hover:text-foreground"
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
