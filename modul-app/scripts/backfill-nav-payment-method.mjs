#!/usr/bin/env node
/**
 * Feltölti nav_outbound_digests.payment_method-ot a lokális NAV XML-ekből.
 *
 * Usage:
 *   node --env-file=.env.local scripts/backfill-nav-payment-method.mjs
 *   node --env-file=.env.local scripts/backfill-nav-payment-method.mjs --dir=../nav-exports/2026-outbound
 *   node --env-file=.env.local scripts/backfill-nav-payment-method.mjs --tenant-id=<uuid>
 *
 * Env: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 */

import { createClient } from '@supabase/supabase-js'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '../..')

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY

function arg(name, fallback = '') {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`))
  return hit ? hit.slice(name.length + 3) : fallback
}

function normalizePay(raw) {
  const v = String(raw ?? '')
    .trim()
    .toUpperCase()
  if (!v) return null
  if (['CASH', 'CARD', 'TRANSFER', 'OTHER', 'VOUCHER'].includes(v)) return v
  return 'OTHER'
}

function parsePaymentMethod(xml) {
  const m = xml.match(/<paymentMethod>([^<]*)<\/paymentMethod>/i)
  return normalizePay(m?.[1])
}

function invoiceNumberFromFile(file, xml) {
  const base = path.basename(file)
  const fromName = base.match(/^(HIP7-SZ-\d+|E-HRSBL-[^_]+|[^_]+)/)
  const m = xml.match(/<invoiceNumber>([^<]+)<\/invoiceNumber>/)
  return (m?.[1] || fromName?.[1] || '').trim()
}

if (!URL || !SERVICE) {
  console.error('Hiányzik NEXT_PUBLIC_SUPABASE_URL vagy SUPABASE_SERVICE_ROLE_KEY')
  process.exit(1)
}

const dir = path.resolve(
  arg('dir', path.join(ROOT, 'nav-exports/2026-outbound'))
)
const tenantArg = arg('tenant-id', process.env.TENANT_ID || '')

const sb = createClient(URL, SERVICE, {
  auth: { persistSession: false, autoRefreshToken: false }
})

const files = fs
  .readdirSync(dir)
  .filter((f) => f.endsWith('.xml'))
  .map((f) => path.join(dir, f))

console.log(`XML: ${files.length} · dir=${dir}`)

let tenantId = tenantArg
if (!tenantId) {
  const { data, error } = await sb
    .from('nav_outbound_digests')
    .select('tenant_id')
    .limit(1)
  if (error || !data?.[0]?.tenant_id) {
    console.error('Nincs tenant a digests táblában', error?.message)
    process.exit(1)
  }
  tenantId = data[0].tenant_id
}
console.log('tenant', tenantId)

console.log('XML parse…')
const byMethod = new Map()
let skipped = 0
for (const file of files) {
  let xml
  try {
    xml = fs.readFileSync(file, 'utf8')
  } catch {
    skipped += 1
    continue
  }
  const method = parsePaymentMethod(xml)
  const invoiceNumber = invoiceNumberFromFile(file, xml)
  if (!method || !invoiceNumber) {
    skipped += 1
    continue
  }
  if (!byMethod.has(method)) byMethod.set(method, [])
  byMethod.get(method).push(invoiceNumber)
}

const now = new Date().toISOString()
let updated = 0
let failed = 0

for (const [method, numbers] of byMethod) {
  console.log(`${method}: ${numbers.length} számla`)
  for (let i = 0; i < numbers.length; i += 200) {
    const slice = numbers.slice(i, i + 200)
    const { data, error } = await sb
      .from('nav_outbound_digests')
      .update({
        payment_method: method,
        payment_method_synced_at: now
      })
      .eq('tenant_id', tenantId)
      .in('invoice_number', slice)
      .select('id')

    if (error) {
      console.warn(method, i, error.message)
      failed += slice.length
    } else {
      updated += data?.length ?? 0
    }
  }
}

const { count: stillNull } = await sb
  .from('nav_outbound_digests')
  .select('id', { count: 'exact', head: true })
  .eq('tenant_id', tenantId)
  .is('payment_method', null)

console.log(
  `kész updated=${updated} failed=${failed} skipped=${skipped} still_null=${stillNull ?? '?'}`
)
