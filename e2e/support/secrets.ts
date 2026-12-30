import { appendFileSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import path from 'node:path'

/**
 * Values generated during a run (passwords, emails, pairing codes) that the
 * sanitizer must remove from artifacts. Workers write; the reporter reads.
 */
const FILE = path.resolve(__dirname, '../../.e2e-secrets/values')

export function registerSecret(value: string): void {
  mkdirSync(path.dirname(FILE), { recursive: true })
  appendFileSync(FILE, `${value}\n`, { mode: 0o600 })
}

export function readSecrets(): string[] {
  try {
    return readFileSync(FILE, 'utf8').split('\n').filter(Boolean)
  } catch {
    return []
  }
}

export function clearSecrets(): void {
  rmSync(path.dirname(FILE), { recursive: true, force: true })
}
