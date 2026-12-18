/**
 * Biztonságos fájlnév: ékezet le (NFD), kisbetű, nem a-z0-9 → "_".
 * Több "_" egybe; elejéről/végéről le. Üres → "dokumentum".
 */

export function safeFilename(raw: string, maxLen?: number): string {
  let s = String(raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
  if (!s) return 'dokumentum'
  if (maxLen != null && maxLen > 0 && s.length > maxLen) {
    s = s.slice(0, maxLen).replace(/_+$/g, '')
    if (!s) return 'dokumentum'
  }
  return s
}

/**
 * Vevő / slug a gépfájl–munkalap névben: csak a-z0-9, szóköz/kötőjel nélkül.
 * Pl. „Mező Dávid” → mezodavid (nem mezo_david).
 */
export function safeFilenameAlnum(raw: string, maxLen?: number): string {
  let s = String(raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
  if (!s) return 'vevo'
  if (maxLen != null && maxLen > 0 && s.length > maxLen) {
    s = s.slice(0, maxLen)
    if (!s) return 'vevo'
  }
  return s
}
