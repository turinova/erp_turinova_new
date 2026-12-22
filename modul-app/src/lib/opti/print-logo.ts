/**
 * Munkalap-nyomtatás logói. Az ajánlat-PDF a teljes felbontást tartja;
 * itt csak a nyomtatott munkalap kap kisebb képet.
 */

export const MUNKALAP_FEJLEC_LOGO_PX = 600
export const MUNKALAP_LABLEC_LOGO_PX = 300

export async function kicsinyitPrintLogo(
  src: string | null | undefined,
  maxWidthPx: number
): Promise<string | null> {
  const raw = src?.trim() || ''
  if (!raw) return null
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return raw
  }
  try {
    const img = await loadImage(raw)
    const w = img.naturalWidth || img.width
    const h = img.naturalHeight || img.height
    if (!(w > 0) || !(h > 0) || w <= maxWidthPx) return raw
    const scale = maxWidthPx / w
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(w * scale))
    canvas.height = Math.max(1, Math.round(h * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) return raw
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/png')
  } catch {
    return raw
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('logo'))
    img.src = src
  })
}

const DATA_URL_RE =
  /data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/]+=*/g

/** Ismétlődő data URL → egy blob: cím. A HTML-ben a rövid src marad. */
export function adatUrlBolBlobSrc(html: string): {
  html: string
  revoke: () => void
} {
  if (
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function' ||
    typeof Blob === 'undefined'
  ) {
    return { html, revoke: () => undefined }
  }
  const found = html.match(DATA_URL_RE)
  if (!found?.length) return { html, revoke: () => undefined }
  const unique = [...new Set(found)]
  const blobs: string[] = []
  let next = html
  for (const dataUrl of unique) {
    const comma = dataUrl.indexOf(',')
    if (comma < 0) continue
    const meta = dataUrl.slice(5, comma)
    const mime = meta.split(';')[0] || 'image/png'
    const bin = atob(dataUrl.slice(comma + 1))
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    const url = URL.createObjectURL(new Blob([bytes], { type: mime }))
    blobs.push(url)
    next = next.split(dataUrl).join(url)
  }
  return {
    html: next,
    revoke: () => {
      for (const url of blobs) {
        try {
          URL.revokeObjectURL(url)
        } catch {
          /* ignore */
        }
      }
    }
  }
}
