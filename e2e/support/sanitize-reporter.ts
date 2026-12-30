import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { FullResult, Reporter, TestCase, TestResult } from '@playwright/test/reporter'
import { supabaseEnv } from './env'
import { findLeaks, sanitizeText, sanitizeZip, type SanitizeOptions } from './sanitize'
import { clearSecrets, readSecrets } from './secrets'

const ROOT = path.resolve(__dirname, '../..')
const OUT = path.join(ROOT, 'e2e-artifacts')

interface Failure {
  name: string
  errors: string[]
  files: string[]
}

/**
 * Copies failure evidence into e2e-artifacts/ with secrets and personal data
 * removed. Raw output stays in test-results/ and must never be uploaded.
 */
export default class SanitizeReporter implements Reporter {
  private failures: Failure[] = []

  onBegin() {
    rmSync(OUT, { recursive: true, force: true })
    clearSecrets()
  }

  onTestEnd(test: TestCase, result: TestResult) {
    if (result.status === 'passed' || result.status === 'skipped') return
    this.failures.push({
      name: test.titlePath().filter(Boolean).join(' ').replace(/[^\w.-]+/g, '-'),
      errors: result.errors.map((e) => e.stack ?? e.message ?? String(e.value)),
      files: result.attachments.flatMap((a) => (a.path ? [a.path] : [])),
    })
  }

  async onEnd(): Promise<{ status?: FullResult['status'] } | void> {
    if (this.failures.length === 0) return clearSecrets()

    const env = supabaseEnv()
    const secrets = [...readSecrets(), env.serviceRoleKey, env.anonKey, env.jwtSecret]
    const options: SanitizeOptions = {
      secrets,
      paths: [
        [ROOT, '<repo>'],
        [os.homedir(), '~'],
      ],
    }

    let leaked = false
    for (const failure of this.failures) {
      const dir = path.join(OUT, failure.name)
      mkdirSync(dir, { recursive: true })
      writeFileSync(path.join(dir, 'errors.txt'), sanitizeText(failure.errors.join('\n\n'), options))

      for (const file of failure.files) {
        const target = path.join(dir, path.basename(file))
        if (file.endsWith('.zip')) {
          const clean = sanitizeZip(readFileSync(file), options)
          // Fail closed: publish nothing that still holds a known secret.
          if (findLeaks(clean, secrets).length > 0) leaked = true
          else writeFileSync(target, clean)
        } else if (/\.(md|txt|json)$/.test(file)) {
          writeFileSync(target, sanitizeText(readFileSync(file, 'utf8'), options))
        }
      }
    }
    clearSecrets()
    console.log(`Sanitized failure artifacts: e2e-artifacts/`)
    if (leaked) {
      console.error('A trace still contained a secret after sanitizing and was not copied.')
      return { status: 'failed' }
    }
  }
}
