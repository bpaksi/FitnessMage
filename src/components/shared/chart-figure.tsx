import { useId } from 'react'
import { ChevronDown } from 'lucide-react'

interface ChartFigureProps {
  title: string
  /** Says in words what the chart shows. */
  summary: string
  columns: [string, string]
  rows: { label: string; value: string }[]
  children?: React.ReactNode
  /** Shown to everyone, such as an empty state. */
  message?: React.ReactNode
}

/**
 * Frame for every chart: a title, a text summary and the values as a table.
 * The drawing is hidden from assistive technology.
 */
export function ChartFigure({ title, summary, columns, rows, children, message }: ChartFigureProps) {
  const id = useId()
  return (
    <figure aria-labelledby={`${id}-title`} aria-describedby={`${id}-summary`} className="space-y-2">
      <figcaption className="space-y-1">
        <span id={`${id}-title`} className="block font-display font-semibold">
          {title}
        </span>
        <span id={`${id}-summary`} className="block text-sm text-muted-foreground">
          {summary}
        </span>
      </figcaption>
      {children && <div aria-hidden="true">{children}</div>}
      {message}
      {rows.length > 0 && (
        <details>
          <summary className="flex min-h-touch items-center gap-1 text-sm text-primary">
            Show values
            <ChevronDown aria-hidden="true" className="size-4 [details[open]_&]:rotate-180" />
          </summary>
          <table className="w-full text-sm tabular-nums">
            <thead>
              <tr className="text-muted-foreground">
                <th scope="col" className="py-1 text-left font-medium">{columns[0]}</th>
                <th scope="col" className="py-1 text-right font-medium">{columns[1]}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.label} className="border-t border-border">
                  <th scope="row" className="py-1 text-left font-normal">{row.label}</th>
                  <td className="py-1 text-right">{row.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </figure>
  )
}
