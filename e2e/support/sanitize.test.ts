import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { findLeaks, sanitizeText, sanitizeZip } from './sanitize'

const options = { secrets: ['s3cret-Passw0rd', 'ABC 234'], paths: [['/home/someone', '~']] as [string, string][] }

describe('sanitizeText', () => {
  it.each([
    ['a known secret', 'fill("s3cret-Passw0rd")', 's3cret-Passw0rd'],
    ['a JWT', 'key eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2ln', 'eyJzdWIiOiIxIn0'],
    ['a device token', `Bearer ${'a1'.repeat(32)}`, 'a1a1a1'],
    ['an email', 'signed in as someone@example.com', 'someone@'],
    ['a cookie header', '{"name":"Cookie","value":"session=abc123"}', 'abc123'],
    ['a cookie list', '{"cookies":[{"name":"x","value":"abc123"}]}', 'abc123'],
    ['a JSON body in a string', JSON.stringify({ text: '{"code":"XYZ789"}' }), 'XYZ789'],
    ['a local path', 'at /home/someone/repo/e2e', '/home/someone'],
  ])('removes %s', (_label, input, leaked) => {
    expect(sanitizeText(input, options)).not.toContain(leaked)
  })

  it('keeps what is needed to debug', () => {
    const line = '{"method":"PATCH","url":"/api/log/1","status":500}'
    expect(sanitizeText(line, options)).toBe(line)
  })
})

describe('sanitizeZip', () => {
  it('scrubs text entries and drops binary ones', () => {
    const zip = zipSync({
      'trace.trace': strToU8('{"value":"s3cret-Passw0rd"}'),
      'resources/image': new Uint8Array([0xff, 0xd8, 0xff, 0x00]),
    })
    const clean = sanitizeZip(zip, options)

    expect(Object.keys(unzipSync(clean))).toEqual(['trace.trace'])
    expect(strFromU8(unzipSync(clean)['trace.trace'])).toContain('[redacted]')
    expect(findLeaks(clean, options.secrets)).toEqual([])
    expect(findLeaks(zip, options.secrets)).toEqual(['trace.trace'])
  })
})
