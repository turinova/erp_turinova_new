import { gunzipSync, inflateSync } from 'node:zlib'

import {
  navPasswordHash,
  navRequestId,
  navRequestSignature,
  navTimestampIso,
  normalizeNavTaxNumber
} from '@/lib/nav/crypto'
import type {
  NavCredentials,
  NavInboundDigest,
  NavOutboundDigest
} from '@/lib/nav/types'
import { resolveNavUnitOfMeasure } from '@/lib/nav/unit-of-measure'
import {
  escapeXml,
  findAllBlocks,
  findFirstText,
  parseAmount,
  textInBlock
} from '@/lib/nav/xml'

const OSA_API = 'https://api.onlineszamla.nav.gov.hu/invoiceService/v3'

function softwareBlock(taxNumber: string): string {
  const id = `HU${taxNumber}OPTINV01`.slice(0, 30)
  return `<software>
    <softwareId>${escapeXml(id)}</softwareId>
    <softwareName>Turinova</softwareName>
    <softwareOperation>ONLINE_SERVICE</softwareOperation>
    <softwareMainVersion>1.0</softwareMainVersion>
    <softwareDevName>Turinova</softwareDevName>
    <softwareDevContact>dev@turinova.hu</softwareDevContact>
  </software>`
}

function userHeader(creds: NavCredentials, now: Date, requestId: string): string {
  const tax = normalizeNavTaxNumber(creds.taxNumber)
  return `<common:header>
    <common:requestId>${escapeXml(requestId)}</common:requestId>
    <common:timestamp>${navTimestampIso(now)}</common:timestamp>
    <common:requestVersion>3.0</common:requestVersion>
    <common:headerVersion>1.0</common:headerVersion>
  </common:header>
  <common:user>
    <common:login>${escapeXml(creds.login)}</common:login>
    <common:passwordHash cryptoType="SHA-512">${navPasswordHash(creds.password)}</common:passwordHash>
    <common:taxNumber>${escapeXml(tax)}</common:taxNumber>
    <common:requestSignature cryptoType="SHA3-512">${navRequestSignature(requestId, now, creds.signKey)}</common:requestSignature>
  </common:user>`
}

async function postOsa(
  op: string,
  creds: NavCredentials,
  innerAfterSoftware: string
): Promise<string> {
  const rootName = `${op[0]!.toUpperCase()}${op.slice(1)}Request`
  let lastErr: Error | null = null

  for (let attempt = 0; attempt < 4; attempt++) {
    const now = new Date()
    const requestId = navRequestId('OX')
    const body = `<?xml version="1.0" encoding="UTF-8"?>
<${rootName} xmlns="http://schemas.nav.gov.hu/OSA/3.0/api"
  xmlns:common="http://schemas.nav.gov.hu/NTCA/1.0/common">
  ${userHeader(creds, now, requestId)}
  ${softwareBlock(normalizeNavTaxNumber(creds.taxNumber))}
  ${innerAfterSoftware}
</${rootName}>`

    const res = await fetch(`${OSA_API}/${op}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/xml; charset=UTF-8',
        Accept: 'application/xml'
      },
      body
    })
    const xml = await res.text()
    const func = findFirstText(xml, 'funcCode')
    if (func === 'OK') return xml

    const err = findFirstText(xml, 'errorCode')
    const msg = findFirstText(xml, 'message')
    lastErr = new Error(
      [err, msg].filter(Boolean).join(': ') || `NAV OSA hiba (${res.status})`
    )
    if (
      err === 'REQUEST_TOO_FAST' ||
      err === 'OPERATION_FAILED' ||
      err === 'SERVICE_UNAVAILABLE' ||
      !err
    ) {
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)))
      continue
    }
    if (attempt < 3) {
      await new Promise((r) => setTimeout(r, 300 * (attempt + 1)))
      continue
    }
  }
  throw lastErr ?? new Error('NAV OSA hívás sikertelen.')
}

function parseOutboundDigestBlock(block: string): NavOutboundDigest | null {
  const invoiceNumber = textInBlock(block, 'invoiceNumber')
  if (!invoiceNumber) return null
  return {
    invoiceNumber,
    batchIndex: textInBlock(block, 'batchIndex') || '',
    invoiceOperation: textInBlock(block, 'invoiceOperation'),
    invoiceCategory: textInBlock(block, 'invoiceCategory'),
    invoiceIssueDate: textInBlock(block, 'invoiceIssueDate'),
    invoiceDeliveryDate: textInBlock(block, 'invoiceDeliveryDate'),
    invoiceNetAmountHuf: parseAmount(
      textInBlock(block, 'invoiceNetAmountHUF') ||
        textInBlock(block, 'invoiceNetAmount')
    ),
    invoiceVatAmountHuf: parseAmount(
      textInBlock(block, 'invoiceVatAmountHUF') ||
        textInBlock(block, 'invoiceVatAmount')
    ),
    customerTaxNumber: textInBlock(block, 'customerTaxNumber'),
    originalInvoiceNumber: textInBlock(block, 'originalInvoiceNumber'),
    currency: textInBlock(block, 'currency')
  }
}

function parseInboundDigestBlock(block: string): NavInboundDigest | null {
  const invoiceNumber = textInBlock(block, 'invoiceNumber')
  if (!invoiceNumber) return null
  return {
    invoiceNumber,
    batchIndex: textInBlock(block, 'batchIndex') || '',
    invoiceOperation: textInBlock(block, 'invoiceOperation'),
    invoiceCategory: textInBlock(block, 'invoiceCategory'),
    invoiceIssueDate: textInBlock(block, 'invoiceIssueDate'),
    invoiceDeliveryDate: textInBlock(block, 'invoiceDeliveryDate'),
    invoiceNetAmountHuf: parseAmount(
      textInBlock(block, 'invoiceNetAmountHUF') ||
        textInBlock(block, 'invoiceNetAmount')
    ),
    invoiceVatAmountHuf: parseAmount(
      textInBlock(block, 'invoiceVatAmountHUF') ||
        textInBlock(block, 'invoiceVatAmount')
    ),
    supplierTaxNumber: textInBlock(block, 'supplierTaxNumber'),
    supplierName: textInBlock(block, 'supplierName'),
    originalInvoiceNumber: textInBlock(block, 'originalInvoiceNumber'),
    currency: textInBlock(block, 'currency'),
    paymentDate: textInBlock(block, 'paymentDate')
  }
}

async function queryDigestsByDirection<T>(
  creds: NavCredentials,
  dateFrom: string,
  dateTo: string,
  direction: 'OUTBOUND' | 'INBOUND',
  parse: (block: string) => T | null,
  keyOf: (row: T) => string
): Promise<T[]> {
  const byKey = new Map<string, T>()
  let page = 1
  let available = 1

  while (page <= available + 2 && page <= 40) {
    const inner = `
  <page>${page}</page>
  <invoiceDirection>${direction}</invoiceDirection>
  <invoiceQueryParams>
    <mandatoryQueryParams>
      <invoiceIssueDate>
        <dateFrom>${escapeXml(dateFrom)}</dateFrom>
        <dateTo>${escapeXml(dateTo)}</dateTo>
      </invoiceIssueDate>
    </mandatoryQueryParams>
  </invoiceQueryParams>`

    const xml = await postOsa('queryInvoiceDigest', creds, inner)
    available = Number(findFirstText(xml, 'availablePage') || available || 1)
    const blocks = findAllBlocks(xml, 'invoiceDigest')
    for (const block of blocks) {
      const row = parse(block)
      if (!row) continue
      byKey.set(keyOf(row), row)
    }
    if (page >= available && blocks.length < 100) break
    if (page > available && blocks.length === 0) break
    page += 1
    await new Promise((r) => setTimeout(r, 200))
  }

  return [...byKey.values()]
}

/** Kimenő digest (max 35 nap / hívás a sync chunkolja). */
export async function queryOutboundDigests(
  creds: NavCredentials,
  dateFrom: string,
  dateTo: string
): Promise<NavOutboundDigest[]> {
  return queryDigestsByDirection(
    creds,
    dateFrom,
    dateTo,
    'OUTBOUND',
    parseOutboundDigestBlock,
    (row) => `${row.invoiceNumber}::${row.batchIndex}`
  )
}

/** Bejövő digest — report / spend. */
export async function queryInboundDigests(
  creds: NavCredentials,
  dateFrom: string,
  dateTo: string
): Promise<NavInboundDigest[]> {
  return queryDigestsByDirection(
    creds,
    dateFrom,
    dateTo,
    'INBOUND',
    parseInboundDigestBlock,
    (row) => `${row.invoiceNumber}::${row.batchIndex}`
  )
}

export type NavInvoiceDataLine = {
  lineIndex: number
  description: string | null
  quantity: number | null
  unitOfMeasure: string | null
  unitPriceNet: number | null
  lineNetHuf: number | null
  /** Cikkszámok (OWN / EAN / OTHER) — VTSZ és más vámtarifa kódok nélkül. */
  productCodes: string[]
  /** VTSZ / KN / TESZOR besorolás — nem azonosít terméket. */
  vtsz: string | null
}

/** Besorolási kódok: sok különböző termék osztozik rajtuk. */
const CLASSIFICATION_CODE_CATEGORIES = new Set([
  'VTSZ',
  'SZJ',
  'KN',
  'TESZOR',
  'AHK',
  'CSK',
  'KT',
  'EJ'
])

function parseLineProductCodes(block: string): {
  codes: string[]
  vtsz: string[]
} {
  const codes: string[] = []
  const vtsz: string[] = []
  const re =
    /<((?:[\w.-]+:)?productCode)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(block)) !== null) {
    const inner = m[2] ?? ''
    const cat = (
      /<(?:[\w.-]+:)?productCodeCategory[^>]*>([^<]+)</i.exec(inner)?.[1] ?? ''
    )
      .trim()
      .toUpperCase()
    const value = (
      /<(?:[\w.-]+:)?productCodeOwnValue[^>]*>([^<]+)</i.exec(inner)?.[1] ??
      /<(?:[\w.-]+:)?productCodeValue[^>]*>([^<]+)</i.exec(inner)?.[1] ??
      ''
    ).trim()
    if (!value) continue
    if (CLASSIFICATION_CODE_CATEGORIES.has(cat)) vtsz.push(value)
    else codes.push(value)
  }
  return { codes: [...new Set(codes)], vtsz: [...new Set(vtsz)] }
}

function decodeInvoiceDataPayload(
  b64: string,
  compressed: boolean
): string {
  const buf = Buffer.from(b64.replace(/\s/g, ''), 'base64')
  if (!compressed) return buf.toString('utf8')
  try {
    return gunzipSync(buf).toString('utf8')
  } catch {
    return inflateSync(buf).toString('utf8')
  }
}

/**
 * NAV tétel cikkszámok: VTSZ/EAN → productCodeValue; Forest OWN → productCodeOwnValue.
 * Exportált teszteléshez / Ár figyelő SKU maphez.
 */
export function parseInvoiceDataLines(invoiceXml: string): NavInvoiceDataLine[] {
  const lineBlocks = findAllBlocks(invoiceXml, 'line')
  const out: NavInvoiceDataLine[] = []
  for (const block of lineBlocks) {
    const lineNumber = Number(textInBlock(block, 'lineNumber') || 0)
    if (!Number.isFinite(lineNumber) || lineNumber <= 0) continue
    const { codes, vtsz } = parseLineProductCodes(block)
    out.push({
      lineIndex: lineNumber,
      description: textInBlock(block, 'lineDescription'),
      quantity: parseAmount(textInBlock(block, 'quantity')),
      unitOfMeasure: resolveNavUnitOfMeasure(
        textInBlock(block, 'unitOfMeasure'),
        textInBlock(block, 'unitOfMeasureOwn')
      ),
      unitPriceNet: parseAmount(textInBlock(block, 'unitPrice')),
      lineNetHuf: parseAmount(
        textInBlock(block, 'lineNetAmountHUF') ||
          textInBlock(block, 'lineNetAmount')
      ),
      productCodes: codes,
      vtsz: vtsz.length ? vtsz.join(',') : null
    })
  }
  return out
}

/** NAV InvoiceData `<paymentMethod>` → CASH|CARD|TRANSFER|OTHER|VOUCHER. */
export function normalizeNavPaymentMethod(
  raw: string | null | undefined
): string | null {
  const v = String(raw ?? '')
    .trim()
    .toUpperCase()
  if (!v) return null
  if (
    v === 'CASH' ||
    v === 'CARD' ||
    v === 'TRANSFER' ||
    v === 'OTHER' ||
    v === 'VOUCHER'
  ) {
    return v
  }
  return 'OTHER'
}

export function parseInvoicePaymentMethod(
  invoiceXml: string
): string | null {
  return normalizeNavPaymentMethod(findFirstText(invoiceXml, 'paymentMethod'))
}

export type OutboundInvoiceExtras = {
  paymentMethod: string | null
}

/** Egy queryInvoiceData XML → fizetési mód. */
export function parseOutboundInvoiceExtras(
  invoiceXml: string
): OutboundInvoiceExtras {
  return {
    paymentMethod: parseInvoicePaymentMethod(invoiceXml)
  }
}

async function fetchOutboundInvoiceXml(
  creds: NavCredentials,
  opts: { invoiceNumber: string; batchIndex?: string }
): Promise<string | null> {
  const batch =
    opts.batchIndex && opts.batchIndex !== ''
      ? `<batchIndex>${escapeXml(opts.batchIndex)}</batchIndex>`
      : ''
  const inner = `
  <invoiceNumberQuery>
    <invoiceNumber>${escapeXml(opts.invoiceNumber)}</invoiceNumber>
    <invoiceDirection>OUTBOUND</invoiceDirection>
    ${batch}
  </invoiceNumberQuery>`

  const xml = await postOsa('queryInvoiceData', creds, inner)
  const b64 = findFirstText(xml, 'invoiceData')
  if (!b64) return null
  const compressed =
    (findFirstText(xml, 'compressedContentIndicator') || '').toLowerCase() ===
    'true'
  return decodeInvoiceDataPayload(b64, compressed)
}

/** Teljes számla XML tételek (bejövő / kimenő). */
export async function queryInvoiceDataLines(
  creds: NavCredentials,
  opts: {
    invoiceNumber: string
    direction: 'INBOUND' | 'OUTBOUND'
    batchIndex?: string
    supplierTaxNumber?: string | null
  }
): Promise<NavInvoiceDataLine[]> {
  const batch =
    opts.batchIndex && opts.batchIndex !== ''
      ? `<batchIndex>${escapeXml(opts.batchIndex)}</batchIndex>`
      : ''
  const supplier =
    opts.direction === 'INBOUND' && opts.supplierTaxNumber
      ? `<supplierTaxNumber>${escapeXml(
          normalizeNavTaxNumber(opts.supplierTaxNumber)
        )}</supplierTaxNumber>`
      : ''
  const inner = `
  <invoiceNumberQuery>
    <invoiceNumber>${escapeXml(opts.invoiceNumber)}</invoiceNumber>
    <invoiceDirection>${opts.direction}</invoiceDirection>
    ${batch}
    ${supplier}
  </invoiceNumberQuery>`

  const xml = await postOsa('queryInvoiceData', creds, inner)
  const b64 = findFirstText(xml, 'invoiceData')
  if (!b64) return []
  const compressed =
    (findFirstText(xml, 'compressedContentIndicator') || '').toLowerCase() ===
    'true'
  const invoiceXml = decodeInvoiceDataPayload(b64, compressed)
  return parseInvoiceDataLines(invoiceXml)
}

/** Kimenő számla fizetési mód (forgálom KP/kártya egyeztetés). */
export async function queryOutboundPaymentMethod(
  creds: NavCredentials,
  opts: { invoiceNumber: string; batchIndex?: string }
): Promise<string | null> {
  const extras = await queryOutboundInvoiceExtras(creds, opts)
  return extras?.paymentMethod ?? null
}

/** Kimenő számla XML: fizetési mód. */
export async function queryOutboundInvoiceExtras(
  creds: NavCredentials,
  opts: { invoiceNumber: string; batchIndex?: string }
): Promise<OutboundInvoiceExtras | null> {
  const invoiceXml = await fetchOutboundInvoiceXml(creds, opts)
  if (!invoiceXml) return null
  return parseOutboundInvoiceExtras(invoiceXml)
}

/** Auth smoke test: 1 napos digest (ma). */
export async function testOsaConnection(
  creds: NavCredentials
): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const today = new Date()
    const iso = today.toISOString().slice(0, 10)
    await queryOutboundDigests(creds, iso, iso)
    return { ok: true }
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error ? err.message : 'NAV Online Számla kapcsolat sikertelen.'
    }
  }
}

export function chunkDateRanges(
  fromIso: string,
  toIso: string,
  maxDays = 7
): Array<{ from: string; to: string }> {
  const out: Array<{ from: string; to: string }> = []
  let cur = new Date(`${fromIso}T12:00:00Z`)
  const end = new Date(`${toIso}T12:00:00Z`)
  while (cur <= end) {
    const chunkEnd = new Date(cur)
    chunkEnd.setUTCDate(chunkEnd.getUTCDate() + (maxDays - 1))
    if (chunkEnd > end) chunkEnd.setTime(end.getTime())
    out.push({
      from: cur.toISOString().slice(0, 10),
      to: chunkEnd.toISOString().slice(0, 10)
    })
    cur = new Date(chunkEnd)
    cur.setUTCDate(cur.getUTCDate() + 1)
  }
  return out
}
