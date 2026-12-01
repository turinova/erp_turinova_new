/** Minimal XML helpers for NAV responses (no heavy dependency). */

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

export function localName(tag: string): string {
  const i = tag.lastIndexOf('}')
  return i >= 0 ? tag.slice(i + 1) : tag
}

export function findFirstText(xml: string, local: string): string | null {
  const re = new RegExp(
    `<(?:[\\w.-]+:)?${local}(?:\\s[^>]*)?>([^<]*)</(?:[\\w.-]+:)?${local}>`,
    'i'
  )
  const m = xml.match(re)
  return m?.[1]?.trim() || null
}

export function findAllBlocks(xml: string, local: string): string[] {
  const re = new RegExp(
    `<(?:[\\w.-]+:)?${local}\\b[^>]*>([\\s\\S]*?)</(?:[\\w.-]+:)?${local}>`,
    'gi'
  )
  const out: string[] = []
  let m: RegExpExecArray | null
  while ((m = re.exec(xml)) !== null) {
    out.push(m[1])
  }
  return out
}

export function textInBlock(block: string, local: string): string | null {
  return findFirstText(`<x>${block}</x>`, local)
}

export function parseAmount(raw: string | null | undefined): number | null {
  if (raw == null || raw.trim() === '') return null
  const n = Number(raw.replace(/\s/g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : null
}
