'use client'

import { useEffect, useState } from 'react'
import { TOKEN_PAIRS } from '@/lib/constants/token-pairs'
import { contrastRatio } from '@/lib/utils/contrast'

const NAMES = [...new Set(TOKEN_PAIRS.flatMap(({ fg, bg }) => [bg, fg])), 'border']

/** Reads the live custom properties so the docs cannot drift from globals.css. */
function useTokens() {
  const [tokens, setTokens] = useState<Record<string, string>>({})
  useEffect(() => {
    const style = getComputedStyle(document.documentElement)
    const next = Object.fromEntries(
      NAMES.map((name) => [name, style.getPropertyValue(`--${name}`).trim()])
    )
    // Stylesheet values only exist after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTokens(next)
  }, [])
  return tokens
}

export function Swatches() {
  const tokens = useTokens()
  return (
    <ul style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(11rem, 100%), 1fr))', gap: 12, padding: 0 }}>
      {NAMES.map((name) => (
        <li key={name} style={{ listStyle: 'none' }}>
          <div className="h-12 rounded-md border" style={{ background: `var(--${name})` }} />
          <code>--{name}</code>
          <br />
          {tokens[name]}
        </li>
      ))}
    </ul>
  )
}

export function ContrastTable() {
  const tokens = useTokens()
  return (
    <div style={{ overflowX: 'auto' }} tabIndex={0} role="region" aria-label="Contrast ratios">
    <table>
      <thead>
        <tr>
          <th>Foreground</th>
          <th>Background</th>
          <th>Ratio</th>
          <th>Minimum</th>
        </tr>
      </thead>
      <tbody>
        {TOKEN_PAIRS.map(({ fg, bg, min }) => (
          <tr key={`${fg}-${bg}`}>
            <td>{fg}</td>
            <td>{bg}</td>
            <td>{tokens[fg] && tokens[bg] ? `${contrastRatio(tokens[fg], tokens[bg]).toFixed(1)}:1` : '…'}</td>
            <td>{min}:1</td>
          </tr>
        ))}
      </tbody>
    </table>
    </div>
  )
}
