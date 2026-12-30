import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'

const REDACTED = '[redacted]'

/** Object keys and header names whose string values are always removed. */
const SENSITIVE_NAME = /^(cookie|set-cookie|authorization|apikey|password|token|code|access_token|refresh_token)$/i

const PATTERNS: [RegExp, string][] = [
  // JWTs (Supabase sessions and API keys)
  [/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, REDACTED],
  // @supabase/ssr session cookie values
  [/base64-[\w+/=-]{16,}/g, REDACTED],
  [/sb_(?:publishable|secret)_[\w-]+/g, REDACTED],
  // Device tokens
  [/\b[0-9a-f]{64}\b/gi, REDACTED],
  [/Bearer\s+[\w.~+/=-]+/g, `Bearer ${REDACTED}`],
  [/(device-token|sb-[\w-]*auth-token(?:\.\d+)?)=[^;"\\\s]+/g, `$1=${REDACTED}`],
  // Credentials inside JSON that is itself a string (request and response bodies)
  [/(\\*"(?:password|token|code|access_token|refresh_token)\\*"\s*:\s*\\*")[^"\\]+/g, `$1${REDACTED}`],
  // Any email address
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}/g, REDACTED],
]

export interface SanitizeOptions {
  /** Exact values to remove, e.g. this run's password and keys. */
  secrets: string[]
  /** Local paths that would reveal who ran the suite, longest first. */
  paths?: [path: string, replacement: string][]
}

export function sanitizeText(text: string, { secrets, paths = [] }: SanitizeOptions): string {
  let out = text.split('\n').map(redactJsonLine).join('\n')
  for (const secret of secrets) {
    if (secret.length < 4) continue
    for (const variant of new Set([secret, encodeURIComponent(secret)])) {
      out = out.replaceAll(variant, REDACTED)
    }
  }
  for (const [pattern, replacement] of PATTERNS) out = out.replace(pattern, replacement)
  for (const [from, to] of paths) out = out.replaceAll(from, to)
  return out
}

/** Trace files are JSON lines; redact by key before the string patterns run. */
function redactJsonLine(line: string): string {
  if (!line.startsWith('{') && !line.startsWith('[')) return line
  try {
    return JSON.stringify(redactValue(JSON.parse(line)))
  } catch {
    return line
  }
}

function redactValue(value: unknown, insideCookies = false): unknown {
  if (Array.isArray(value)) return value.map((item) => redactValue(item, insideCookies))
  if (value === null || typeof value !== 'object') return value

  const record = value as Record<string, unknown>
  const namedSensitive =
    insideCookies || (typeof record.name === 'string' && SENSITIVE_NAME.test(record.name))

  return Object.fromEntries(
    Object.entries(record).map(([key, item]) => {
      if (typeof item === 'string' && (SENSITIVE_NAME.test(key) || (key === 'value' && namedSensitive))) {
        return [key, REDACTED]
      }
      return [key, redactValue(item, key === 'cookies')]
    }),
  )
}

function decodeUtf8(bytes: Uint8Array): string | null {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return null
  }
}

/** Scrubs every text entry of a trace zip and drops everything that is binary. */
export function sanitizeZip(zip: Uint8Array, options: SanitizeOptions): Uint8Array {
  const clean: Record<string, Uint8Array> = {}
  for (const [name, bytes] of Object.entries(unzipSync(zip))) {
    const text = decodeUtf8(bytes)
    if (text === null || text.includes('\u0000')) continue
    clean[name] = strToU8(sanitizeText(text, options))
  }
  return zipSync(clean)
}

/** Returns the zip entries that still contain one of the secrets. */
export function findLeaks(zip: Uint8Array, secrets: string[]): string[] {
  return Object.entries(unzipSync(zip))
    .filter(([, bytes]) => {
      const text = strFromU8(bytes)
      return secrets.some((secret) => secret.length >= 4 && text.includes(secret))
    })
    .map(([name]) => name)
}
