import { toast } from 'sonner'

/** Acts first, then offers Undo; no confirmation dialog. */
export function showUndoableToast(message: string, onUndo: () => void) {
  return toast(message, {
    duration: 5000,
    action: { label: 'Undo', onClick: () => onUndo() },
  })
}
