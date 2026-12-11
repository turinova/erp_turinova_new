'use client'

import dynamic from 'next/dynamic'
import { useMemo } from 'react'

import { formatMaterialQty } from '@/lib/handover-slip/build-data'
import { qrSvgMarkup } from '@/lib/handover-slip/qr-svg'
import type {
  HandoverSlipCopyType,
  HandoverSlipData,
  HandoverSlipSettings
} from '@/lib/handover-slip/types'
import { cn } from '@/lib/utils'

const Barcode = dynamic(() => import('react-barcode'), { ssr: false })

/** ESC/POS Font A 80mm: PAPER_WIDTH = 48 karakter. */
const PAPER_WIDTH = 48

function sanitizeBarcodeForCODE128(barcode: string): string {
  let sanitized = barcode.replace(/[^\x20-\x7E]/g, '')
  if (!sanitized) sanitized = '0'
  return sanitized
}

/** ESC: cégnév max 24, különben slice(0,21)+'...' */
function companyNameForSlip(name: string): string {
  if (name.length > 24) return name.slice(0, 21) + '...'
  return name
}

/** ESC service qty formázás. */
function formatServiceQty(quantity: number, unit: string): string {
  return quantity % 1 === 0
    ? `${quantity} ${unit}`
    : `${quantity.toFixed(2)} ${unit}`
}

/** ESC: dátum + HH:MM, nincs másodperc. */
function formatPrintDatetime(d = new Date()): string {
  const date = d.toLocaleDateString('hu-HU')
  const time = d.toLocaleTimeString('hu-HU', {
    hour: '2-digit',
    minute: '2-digit'
  })
  return `Nyomtatva: ${date} ${time}`
}

function ThickRule() {
  return (
    <p className="my-0.5 whitespace-pre font-mono text-[12px] leading-none tracking-normal">
      {'='.repeat(PAPER_WIDTH)}
    </p>
  )
}

function DashedRule() {
  return (
    <p className="my-1 whitespace-pre font-mono text-[12px] leading-none tracking-normal text-ink/80">
      {'-'.repeat(PAPER_WIDTH)}
    </p>
  )
}

function SlipRow({
  left,
  right,
  bold,
  muted
}: {
  left: string
  right: string
  bold?: boolean
  muted?: boolean
}) {
  return (
    <div
      className={cn(
        'flex justify-between gap-2',
        bold && 'font-bold',
        muted && 'text-ink-secondary'
      )}
    >
      <span className="min-w-0 break-words">{left}</span>
      <span className="shrink-0 tabular-nums">{right}</span>
    </div>
  )
}

type HandoverSlipPreviewProps = {
  data: HandoverSlipData
  settings: HandoverSlipSettings
  copyType: HandoverSlipCopyType
  className?: string
}

/**
 * ESC/POS layout mirror — ugyanaz a szekció/sorrend/label mint
 * `generateHandoverEscPos` (WebUSB igazságforrás).
 */
export function HandoverSlipPreview({
  data,
  settings,
  copyType,
  className
}: HandoverSlipPreviewProps) {
  const qrUrl = data.reviewQr?.url ?? null
  const reviewQrSvg = useMemo(
    () => (qrUrl ? qrSvgMarkup(qrUrl, 96) : ''),
    [qrUrl]
  )

  const showMaterials =
    settings.showMaterials && data.materials.length > 0
  const showServices =
    settings.showServices && data.services.length > 0
  const showFees = settings.showFees && data.feeLines.length > 0
  const showAccessories =
    settings.showAccessories && data.accessoryLines.length > 0
  const showLegal =
    settings.showLegalText && Boolean(settings.legalText.trim())
  const showGate =
    copyType === 'original' &&
    settings.showGateLine &&
    Boolean(settings.gateLineText.trim())

  return (
    <div
      className={cn(
        // 80mm ESC Font A = 48 karakter: tartalom szélesség = 48ch (+ padding)
        'mx-auto w-fit max-w-full rounded-md border border-border bg-white p-3 font-mono text-[12px] leading-snug text-ink shadow-sm',
        className
      )}
      aria-label="Átvételi blokk előnézet"
    >
      <div className="w-[48ch] max-w-full">
      <ThickRule />
      <p className="text-center text-[13px] font-bold leading-tight">
        Átvételi elismervény
      </p>
      {copyType === 'customer' ? (
        <p className="mt-0.5 text-center text-[13px] font-bold leading-tight">
          {settings.customerCopyLabel || 'Vevői példány'}
        </p>
      ) : null}
      <ThickRule />

      {data.company.name ? (
        <p className="mt-1 text-center text-[13px] font-bold leading-tight">
          {companyNameForSlip(data.company.name)}
        </p>
      ) : null}
      {settings.showCompanyAddress ? (
        <p className="text-center text-ink-secondary">
          {[data.company.postalCode, data.company.city, data.company.address]
            .filter(Boolean)
            .join(' ')}
        </p>
      ) : null}
      {settings.showCompanyPhone && data.company.phone ? (
        <p className="text-center text-ink-secondary">{data.company.phone}</p>
      ) : null}
      {settings.showCompanyEmail && data.company.email ? (
        <p className="text-center text-ink-secondary">{data.company.email}</p>
      ) : null}
      {settings.showTaxNumber && data.company.taxNumber ? (
        <p className="text-center text-ink-secondary">
          Adószám: {data.company.taxNumber}
        </p>
      ) : null}

      <DashedRule />

      <div className="font-bold">
        {settings.showOrderNumber ? (
          <p>Megrendelés száma: {data.orderNumber}</p>
        ) : null}
        {settings.showCustomerName ? (
          <p>Ügyfél neve: {data.customerName}</p>
        ) : null}
      </div>

      <DashedRule />

      {showMaterials ? (
        <>
          <SlipRow left="Anyag" right="Mennyiség" bold />
          <DashedRule />
          {data.materials.map((m) => (
            <div key={m.name + m.chargedSqm} className="mb-0.5">
              <SlipRow
                left={m.name}
                right={formatMaterialQty(m, settings.qtyFormat)}
              />
              {settings.showEdge && m.edgeLengthM > 0.001 ? (
                <SlipRow
                  left=""
                  right={`Élzáró: ${m.edgeLengthM.toFixed(2)} m`}
                  muted
                />
              ) : null}
            </div>
          ))}
          <DashedRule />
        </>
      ) : null}

      {showServices ? (
        <>
          <SlipRow left="Megnevezés" right="Mennyiség" bold />
          <DashedRule />
          {data.services.map((s) => (
            <SlipRow
              key={s.name}
              left={s.name}
              right={formatServiceQty(s.quantity, s.unit)}
            />
          ))}
          <DashedRule />
        </>
      ) : null}

      {showFees ? (
        <>
          {data.feeLines.map((f) => (
            <SlipRow key={f.name} left={f.name} right={`${f.qty}`} />
          ))}
          <DashedRule />
        </>
      ) : null}

      {showAccessories ? (
        <>
          {data.accessoryLines.map((a) => (
            <SlipRow
              key={a.name}
              left={a.name}
              right={`${a.qty} db`}
            />
          ))}
          <DashedRule />
        </>
      ) : null}

      {showLegal ? (
        <p className="text-center text-[10px] leading-snug text-ink-secondary">
          {settings.legalText}
        </p>
      ) : null}

      {showGate ? (
        <p className="text-center text-[10px] font-bold leading-snug">
          {settings.gateLineText}
        </p>
      ) : null}

      {copyType === 'original' && settings.showSignatures ? (
        <div className="mt-1 space-y-0.5">
          <p>Ügyfél aláírása:</p>
          <div className="h-3" />
          <DashedRule />
          <p>Átadó munkatárs neve:</p>
          <div className="h-3" />
          <DashedRule />
        </div>
      ) : null}

      {copyType === 'customer' && reviewQrSvg ? (
        <div className="my-2 flex flex-col items-center gap-1">
          <p className="text-center text-[11px] font-bold">
            {data.reviewQr!.text}
          </p>
          <div
            // Csak a qrSvgMarkup kimenete kerülhet ide (nem felhasználói HTML).
            dangerouslySetInnerHTML={{ __html: reviewQrSvg }}
          />
        </div>
      ) : null}

      {settings.showBarcode && data.barcode?.trim() ? (
        <div className="mt-1 flex flex-col items-center">
          <Barcode
            value={sanitizeBarcodeForCODE128(data.barcode.trim())}
            format="CODE128"
            width={1.4}
            height={36}
            displayValue={false}
            margin={0}
            background="#ffffff"
            lineColor="#000000"
          />
        </div>
      ) : null}

      {settings.showPrintDatetime ? (
        <p className="text-center text-[10px] text-ink-secondary">
          {formatPrintDatetime()}
        </p>
      ) : null}
      </div>
    </div>
  )
}
