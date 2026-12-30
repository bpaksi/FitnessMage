'use client'

import { toast } from 'sonner'
import { apiClient, getUserErrorMessage, isAuthLossError } from '@/lib/mobile/api-client'
import { showUndoableToast } from '@/components/shared/undo-toast'

export function showUndoToast(entryId: string, foodName: string, onUndo: () => void) {
  const performUndo = async () => {
    try {
      await apiClient(`/api/log/${entryId}`, { method: 'DELETE' })
      onUndo()
    } catch (err) {
      if (isAuthLossError(err)) return
      toast.error(getUserErrorMessage(err, 'Unable to undo entry. Please try again.'), {
        action: {
          label: 'Retry',
          onClick: () => {
            void performUndo()
          },
        },
      })
    }
  }

  showUndoableToast(`Added ${foodName}`, () => {
    void performUndo()
  })
}
