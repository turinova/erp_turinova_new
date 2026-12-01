import { createHash, randomBytes } from 'crypto'

export function navPasswordHash(password: string): string {
  return createHash('sha512').update(password, 'utf8').digest('hex').toUpperCase()
}

export function navRequestSignature(
  requestId: string,
  tsUtc: Date,
  signKey: string
): string {
  const stamp = [
    tsUtc.getUTCFullYear().toString(),
    String(tsUtc.getUTCMonth() + 1).padStart(2, '0'),
    String(tsUtc.getUTCDate()).padStart(2, '0'),
    String(tsUtc.getUTCHours()).padStart(2, '0'),
    String(tsUtc.getUTCMinutes()).padStart(2, '0'),
    String(tsUtc.getUTCSeconds()).padStart(2, '0')
  ].join('')
  const raw = `${requestId}${stamp}${signKey}`
  return createHash('sha3-512').update(raw, 'utf8').digest('hex').toUpperCase()
}

export function navRequestId(prefix: string): string {
  return `${prefix}${randomBytes(10).toString('hex')}`
}

export function navTimestampIso(now: Date): string {
  // NAV: másodperc + 3 jegyű ms, UTC
  return now.toISOString().replace(/(\.\d{3})\d*Z$/, '$1Z')
}

/** NAV adószám: első 8 számjegy. */
export function normalizeNavTaxNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '')
  return digits.slice(0, 8)
}
