/**
 * Munkalap nyomtatás: külön ablak + zárolt document.title.
 *
 * Chrome/Safari „Mentés PDF-be” a nyomtató ablak címét veszi.
 * A Cursor / IDE böngésző a szülő tabhoz gyakran „ — erp_turinova_new”
 * toldalékot tesz — ezért nem a szülő iframe-re támaszkodunk, hanem
 * sync window.open + title lock a print alatt.
 */

function waitForImages(doc: Document): Promise<void> {
  const imgs = Array.from(doc.images)
  if (!imgs.length) return Promise.resolve()
  return Promise.all(
    imgs.map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete) {
            resolve()
            return
          }
          img.addEventListener('load', () => resolve(), { once: true })
          img.addEventListener('error', () => resolve(), { once: true })
        })
    )
  ).then(() => undefined)
}

export type PrintHtmlOpts = {
  /** Javasolt mentési név (pl. munkalap_vevo_1203_449). */
  fileTitle?: string
  /** Ha fileTitle üres: munkalap_{rendeles} fallback. */
  rendeles?: string
}

/** Exportált a tesztekhez / hívók ellenőrzéséhez. */
export function resolvePrintTitle(opts?: PrintHtmlOpts): string {
  const raw = opts?.fileTitle?.trim()
  if (raw) return raw
  const rendeles = (opts?.rendeles ?? '').trim() || '0'
  const fallback = `munkalap_${rendeles}`
  console.error(
    '[printHtmlDocument] fileTitle üres — fallback cím:',
    fallback
  )
  return fallback
}

/** IDE / layout toldalékok levágása, ha mégis rákerülnének. */
export function stripPrintTitleSuffix(title: string): string {
  return title
    .replace(/\s*[—–|·-]\s*erp_turinova_new\s*$/i, '')
    .replace(/\s*[—–|·-]\s*Turinova(?:\s+Platform)?\s*$/i, '')
    .trim()
}

function forceDocumentTitle(doc: Document, title: string): () => void {
  const apply = () => {
    if (doc.title !== title) doc.title = title
    const el = doc.querySelector('title')
    if (el && el.textContent !== title) el.textContent = title
  }
  apply()
  const root = doc.documentElement
  if (!root || typeof MutationObserver === 'undefined') {
    return () => undefined
  }
  const obs = new MutationObserver(() => apply())
  obs.observe(root, {
    subtree: true,
    childList: true,
    characterData: true
  })
  return () => obs.disconnect()
}

export async function printHtmlDocument(
  html: string,
  opts?: PrintHtmlOpts
): Promise<void> {
  if (typeof document === 'undefined' || typeof window === 'undefined') return
  const fileTitle = stripPrintTitleSuffix(resolvePrintTitle(opts))
  const prevParentTitle = document.title

  // Sync open — await előtt, különben popup blocker.
  const popup = window.open('about:blank', '_blank')
  const parentUnlock = forceDocumentTitle(document, fileTitle)

  const restoreParent = () => {
    parentUnlock()
    document.title = prevParentTitle
  }

  const cleanupPopup = (w: Window, unlock: () => void) => {
    unlock()
    try {
      w.close()
    } catch {
      /* ignore */
    }
  }

  if (popup) {
    try {
      popup.document.open()
      popup.document.write(html)
      popup.document.close()
      const unlockPopup = forceDocumentTitle(popup.document, fileTitle)
      await waitForImages(popup.document)
      await new Promise((r) => setTimeout(r, 50))
      forceDocumentTitle(popup.document, fileTitle)

      const onAfter = () => {
        restoreParent()
        cleanupPopup(popup, unlockPopup)
        popup.removeEventListener('afterprint', onAfter)
        window.removeEventListener('afterprint', onAfter)
      }
      popup.addEventListener('afterprint', onAfter)
      window.addEventListener('afterprint', onAfter)

      popup.focus()
      popup.print()

      window.setTimeout(() => {
        restoreParent()
        cleanupPopup(popup, unlockPopup)
      }, 1000)
      return
    } catch (e) {
      try {
        popup.close()
      } catch {
        /* ignore */
      }
      console.error('[printHtmlDocument] popup print failed, iframe fallback', e)
    }
  }

  // Fallback: rejtett iframe (ha a popup blokkolva van)
  const iframe = document.createElement('iframe')
  iframe.setAttribute('aria-hidden', 'true')
  iframe.style.cssText =
    'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;pointer-events:none'
  document.body.appendChild(iframe)
  const doc = iframe.contentDocument
  const win = iframe.contentWindow
  if (!doc || !win) {
    iframe.remove()
    restoreParent()
    throw new Error('A nyomtatási keret nem nyílt meg.')
  }
  doc.open()
  doc.write(html)
  doc.close()
  await waitForImages(doc)
  await new Promise((r) => setTimeout(r, 50))

  const unlockIframe = forceDocumentTitle(doc, fileTitle)
  forceDocumentTitle(document, fileTitle)

  const onAfterPrint = () => {
    restoreParent()
    unlockIframe()
    win.removeEventListener('afterprint', onAfterPrint)
    window.removeEventListener('afterprint', onAfterPrint)
  }
  win.addEventListener('afterprint', onAfterPrint)
  window.addEventListener('afterprint', onAfterPrint)

  win.focus()
  win.print()

  window.setTimeout(() => {
    restoreParent()
    unlockIframe()
  }, 1000)

  window.setTimeout(() => {
    restoreParent()
    unlockIframe()
    iframe.remove()
  }, 60_000)
}
