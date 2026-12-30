/** Short buzz on add and delete actions, where the device has one. */
export function vibrate() {
  if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(50)
}
