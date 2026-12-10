import { createHash } from 'crypto'
import JSZip from 'jszip'

import {
  navPasswordHash,
  navRequestId,
  navRequestSignature,
  navTimestampIso,
  normalizeNavTaxNumber
} from '@/lib/nav/crypto'
import type { NavCredentials, NavOpgReceipt } from '@/lib/nav/types'
import { escapeXml, findAllBlocks, findFirstText, textInBlock } from '@/lib/nav/xml'

const OPG_API =
  'https://api-onlinepenztargep.nav.gov.hu/queryCashRegisterFile/v1'

export type CashRegisterStatus = {
  apNumber: string
  minAvailableFileNumber: number
  maxAvailableFileNumber: number
  lastFileDate?: string
}

function soapEnvelope(creds: NavCredentials, rootName: string, inner: string): string {
  const now = new Date()
  const requestId = navRequestId('OP')
  const tax = normalizeNavTaxNumber(creds.taxNumber)
  const softwareId = `HU${tax}OPTINV01`.slice(0, 30)
  return `<?xml version="1.0" encoding="UTF-8"?>
<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope"
  xmlns:api="http://schemas.nav.gov.hu/OPF/1.0/api"
  xmlns:com="http://schemas.nav.gov.hu/NTCA/1.0/common">
  <soap:Header/>
  <soap:Body>
    <api:${rootName}>
      <com:header>
        <com:requestId>${escapeXml(requestId)}</com:requestId>
        <com:timestamp>${navTimestampIso(now)}</com:timestamp>
        <com:requestVersion>1.0</com:requestVersion>
        <com:headerVersion>1.0</com:headerVersion>
      </com:header>
      <com:user>
        <com:login>${escapeXml(creds.login)}</com:login>
        <com:passwordHash cryptoType="SHA-512">${navPasswordHash(creds.password)}</com:passwordHash>
        <com:taxNumber>${escapeXml(tax)}</com:taxNumber>
        <com:requestSignature cryptoType="SHA3-512">${navRequestSignature(requestId, now, creds.signKey)}</com:requestSignature>
      </com:user>
      <api:software>
        <api:softwareId>${escapeXml(softwareId)}</api:softwareId>
        <api:softwareName>Turinova</api:softwareName>
        <api:softwareOperation>ONLINE_SERVICE</api:softwareOperation>
        <api:softwareMainVersion>1.0</api:softwareMainVersion>
        <api:softwareDevName>Turinova</api:softwareDevName>
        <api:softwareDevContact>dev@turinova.hu</api:softwareDevContact>
        <api:softwareDevCountryCode>HU</api:softwareDevCountryCode>
        <api:softwareDevTaxNumber>${escapeXml(tax)}</api:softwareDevTaxNumber>
      </api:software>
      ${inner}
    </api:${rootName}>
  </soap:Body>
</soap:Envelope>`
}

function parseMultipart(
  contentType: string,
  raw: Buffer
): { xml: string; parts: Map<string, Buffer> } {
  const parts = new Map<string, Buffer>()
  const boundaryMatch = /boundary="?([^";]+)"?/i.exec(contentType)
  if (!boundaryMatch && !raw.subarray(0, 80).includes(Buffer.from('--'))) {
    const start = raw.indexOf(0x3c) // <
    return { xml: raw.subarray(start >= 0 ? start : 0).toString('utf8'), parts }
  }

  let boundary = boundaryMatch?.[1]
  if (!boundary) {
    const first = raw.toString('utf8', 0, Math.min(raw.length, 120))
    const m = /^--([^\r\n]+)/.exec(first)
    boundary = m?.[1]
  }
  if (!boundary) {
    const start = raw.indexOf(0x3c)
    return { xml: raw.subarray(start >= 0 ? start : 0).toString('utf8'), parts }
  }

  const sep = Buffer.from(`--${boundary}`)
  const chunks = splitBuffer(raw, sep)
  let xml: string | null = null
  for (const chunk of chunks) {
    if (chunk.length < 4 || chunk.subarray(0, 2).equals(Buffer.from('--'))) continue
    const trimmed = chunk[0] === 0x0d && chunk[1] === 0x0a ? chunk.subarray(2) : chunk
    const headerEnd = indexOfBuffer(trimmed, Buffer.from('\r\n\r\n'))
    if (headerEnd < 0) continue
    const head = trimmed.subarray(0, headerEnd).toString('utf8')
    let body = trimmed.subarray(headerEnd + 4)
    if (body.subarray(-2).equals(Buffer.from('\r\n'))) {
      body = body.subarray(0, body.length - 2)
    }
    const cidM = /Content-ID:\s*<?([^>\r\n]+)>?/i.exec(head)
    if (cidM?.[1]) {
      const cid = cidM[1].trim()
      parts.set(cid, body)
      parts.set(cid.replace(/@/g, '%40'), body)
      parts.set(cid.replace(/%40/g, '@'), body)
    }
    if (!xml && body.includes(Buffer.from('Envelope'))) {
      xml = body.toString('utf8')
    }
  }
  if (!xml) throw new Error('OPG válaszban nincs SOAP XML.')
  return { xml, parts }
}

function splitBuffer(buf: Buffer, sep: Buffer): Buffer[] {
  const out: Buffer[] = []
  let start = 0
  while (start < buf.length) {
    const idx = indexOfBuffer(buf, sep, start)
    if (idx < 0) {
      out.push(buf.subarray(start))
      break
    }
    if (idx > start) out.push(buf.subarray(start, idx))
    start = idx + sep.length
  }
  return out
}

function indexOfBuffer(hay: Buffer, needle: Buffer, from = 0): number {
  return hay.indexOf(needle, from)
}

async function postOpg(
  op: string,
  creds: NavCredentials,
  rootName: string,
  inner: string
): Promise<{ xml: string; parts: Map<string, Buffer> }> {
  const body = soapEnvelope(creds, rootName, inner)
  const res = await fetch(`${OPG_API}/${op}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/soap+xml;charset=UTF-8',
      Accept: 'application/soap+xml, multipart/related, application/xml'
    },
    body
  })
  const ab = await res.arrayBuffer()
  const raw = Buffer.from(ab)
  const ctype = res.headers.get('content-type') || ''
  return parseMultipart(ctype, raw)
}

export async function queryCashRegisterStatus(
  creds: NavCredentials
): Promise<CashRegisterStatus[]> {
  const { xml } = await postOpg(
    'queryCashRegisterStatus',
    creds,
    'QueryCashRegisterStatusRequest',
    '<api:cashRegisterStatusQuery/>'
  )
  const func = findFirstText(xml, 'funcCode')
  if (func !== 'OK') {
    const err = findFirstText(xml, 'errorCode')
    const msg = findFirstText(xml, 'message')
    throw new Error(
      [err, msg].filter(Boolean).join(': ') || 'Pénztárgép státusz lekérdezés sikertelen.'
    )
  }
  const blocks = findAllBlocks(xml, 'cashRegisterStatus')
  const rows: CashRegisterStatus[] = []
  for (const block of blocks) {
    const ap = textInBlock(block, 'APNumber')
    if (!ap) continue
    rows.push({
      apNumber: ap,
      minAvailableFileNumber: Number(textInBlock(block, 'minAvailableFileNumber') || 0),
      maxAvailableFileNumber: Number(textInBlock(block, 'maxAvailableFileNumber') || 0),
      lastFileDate: textInBlock(block, 'lastFileDate') || undefined
    })
  }
  return rows
}

async function extractXmlPayloads(blob: Buffer): Promise<Buffer[]> {
  const out: Buffer[] = []
  if (blob.length >= 2 && blob[0] === 0x50 && blob[1] === 0x4b) {
    const zip = await JSZip.loadAsync(blob)
    for (const name of Object.keys(zip.files)) {
      const file = zip.files[name]
      if (!file || file.dir) continue
      const inner = Buffer.from(await file.async('nodebuffer'))
      out.push(...(await extractXmlPayloads(inner)))
    }
    return out
  }
  const start = blob.indexOf(Buffer.from('<?xml'))
  const endTag = Buffer.from('</ROWS>')
  const end = blob.indexOf(endTag)
  if (start >= 0 && end > start) {
    out.push(blob.subarray(start, end + endTag.length))
    return out
  }
  if (blob[0] === 0x3c) out.push(blob)
  return out
}

function parseNynReceipts(
  xmlBuf: Buffer,
  cashRegisterId: string,
  fileNumber: number
): NavOpgReceipt[] {
  const xml = xmlBuf.toString('utf8')
  const blocks = findAllBlocks(xml, 'NYN')
  const rows: NavOpgReceipt[] = []
  for (const block of blocks) {
    const dts = textInBlock(block, 'DTS')
    const receiptNo = textInBlock(block, 'NSZ')
    if (!dts || !receiptNo) continue
    const sum = Number(textInBlock(block, 'SUM') || 0)
    // DRC/FE1 nested — findAllBlocks may flatten; try FE1/FE2 direct
    const cash = Number(textInBlock(block, 'FE1') || 0)
    const card = Number(textInBlock(block, 'FE2') || 0)
    const cnc = textInBlock(block, 'CNC') || '0'
    rows.push({
      cashRegisterId,
      fileNumber,
      receiptNo,
      dts,
      sumGross: Number.isFinite(sum) ? sum : 0,
      payCash: Number.isFinite(cash) ? cash : 0,
      payCard: Number.isFinite(card) ? card : 0,
      cnc
    })
  }
  return rows
}

export async function downloadCashRegisterFiles(
  creds: NavCredentials,
  apNumber: string,
  fileStart: number,
  fileEnd: number
): Promise<
  Array<{
    fileNumber: number
    sha: string
    receipts: NavOpgReceipt[]
  }>
> {
  const inner = `
      <api:cashRegisterFileDataQuery>
        <api:APNumber>${escapeXml(apNumber)}</api:APNumber>
        <api:fileNumberStart>${fileStart}</api:fileNumberStart>
        <api:fileNumberEnd>${fileEnd}</api:fileNumberEnd>
      </api:cashRegisterFileDataQuery>`

  const { xml, parts } = await postOpg(
    'queryCashRegisterFile',
    creds,
    'QueryCashRegisterFileDataRequest',
    inner
  )
  const func = findFirstText(xml, 'funcCode')
  if (func !== 'OK') {
    const err = findFirstText(xml, 'errorCode')
    const msg = findFirstText(xml, 'message')
    throw new Error(
      [err, msg].filter(Boolean).join(': ') ||
        `OPG fájl ${apNumber} ${fileStart}-${fileEnd} sikertelen.`
    )
  }

  const fileBlocks = findAllBlocks(xml, 'cashRegisterFileData')
  const results: Array<{
    fileNumber: number
    sha: string
    receipts: NavOpgReceipt[]
  }> = []

  for (let i = 0; i < fileBlocks.length; i++) {
    const block = fileBlocks[i]!
    const fileNumber = fileStart + i
    let blob: Buffer | null = null
    const hrefM = /href="cid:([^"]+)"/i.exec(block)
    if (hrefM?.[1]) {
      const cid = hrefM[1]
      blob =
        parts.get(cid) ||
        parts.get(cid.replace(/%40/g, '@')) ||
        parts.get(cid.replace(/@/g, '%40')) ||
        null
    }
    const b64 = textInBlock(block, 'cashRegisterFile')
    if (!blob && b64) {
      blob = Buffer.from(b64, 'base64')
    }
    if (!blob || blob.length === 0) continue
    const sha = createHash('sha256').update(blob).digest('hex')
    const xmls = await extractXmlPayloads(blob)
    const receipts: NavOpgReceipt[] = []
    for (const x of xmls) {
      receipts.push(...parseNynReceipts(x, apNumber, fileNumber))
    }
    results.push({ fileNumber, sha, receipts })
  }
  return results
}

export async function testOpgConnection(
  creds: NavCredentials
): Promise<{ ok: true; registers: number } | { ok: false; message: string }> {
  try {
    const regs = await queryCashRegisterStatus(creds)
    return { ok: true, registers: regs.length }
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Pénztárgép napló kapcsolat sikertelen.'
    if (/FORBIDDEN|Jogosultság/i.test(message)) {
      return {
        ok: false,
        message:
          'Nincs OPG jog. Az Online Számlában a technikai usernél pipáld be: „OPG napló lekérdezés”.'
      }
    }
    return { ok: false, message }
  }
}
