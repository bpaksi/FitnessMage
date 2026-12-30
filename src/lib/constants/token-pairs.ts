/** Colour pairs the design system promises, with the WCAG minimum for each use. */
const SURFACES = ['background', 'card', 'popover', 'secondary', 'accent'] as const
const TEXT = [
  'foreground',
  'muted-foreground',
  'primary',
  'destructive',
  'success',
  'above-target',
  'calories',
  'protein',
  'carbs',
  'fat',
  'water',
  'supplement',
] as const
const FILLS = ['primary', 'destructive', 'success', 'warning', 'above-target', 'supplement', 'carbs'] as const

export const TOKEN_PAIRS: { fg: string; bg: string; min: number }[] = [
  ...TEXT.flatMap((fg) => SURFACES.map((bg) => ({ fg, bg, min: 4.5 }))),
  // Ink on filled controls.
  ...FILLS.map((bg) => ({
    fg: bg === 'carbs' || bg === 'supplement' ? 'primary-foreground' : `${bg}-foreground`,
    bg,
    min: 4.5,
  })),
  // Control boundaries and focus rings (non-text, 1.4.11).
  ...(['background', 'card', 'popover'] as const).flatMap((bg) => [
    { fg: 'input', bg, min: 3 },
    { fg: 'ring', bg, min: 3 },
  ]),
]
