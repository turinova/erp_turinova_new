/**
 * Munkalap nyomtatás: külön ablak + zárolt document.title.
 *
 * Chrome/Safari „Mentés PDF-be” a nyomtató ablak címét veszi.
 * A Cursor / IDE böngésző a szülő tabhoz gyakran „ — erp_turinova_new”
 * toldalékot tesz — ezért nem a szülő iframe-re támaszkodunk, hanem
 * sync window.open + title lock a print alatt.
 *
 * A hívó az afterprint-ig vár. Tartalék: 60 s.
 */

import { adatUrlBolBlobSrc } from '@/lib/opti/print-logo'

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
  if (typeof MutationObserver === 'undefined') {
    return () => undefined
  }
  const obs = new MutationObserver(() => apply())
  const titleEl = doc.querySelector('title')
  if (titleEl) {
    obs.observe(titleEl, { characterData: true, childList: true, subtree: true })
  }
  if (doc.head) {
    obs.observe(doc.head, { childList: true })
  }
  return () => obs.disconnect()
}

function waitForPrintEnd(
  targets: Array<Window | null | undefined>,
  timeoutMs: number
): Promise<void> {
  return new Promise((resolve) => {
    let done = false
    const finish = () => {
      if (done) return
      done = true
      for (const w of targets) {
        try {
          w?.removeEventListener('afterprint', finish)
        } catch {
          /* ignore */
        }
      }
      window.clearTimeout(timer)
      resolve()
    }
    for (const w of targets) {
      try {
        w?.addEventListener('afterprint', finish)
      } catch {
        /* ignore */
      }
    }
    const timer = window.setTimeout(finish, timeoutMs)
  })
}

const PRINT_FALLBACK_MS = 60_000

export async function printHtmlDocument(
  html: string,
  opts?: PrintHtmlOpts
): Promise<void> {
  if (typeof document === 'undefined' || typeof window === 'undefined') return
  const fileTitle = stripPrintTitleSuffix(resolvePrintTitle(opts))
  const prevParentTitle = document.title
  const prepared = adatUrlBolBlobSrc(html)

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

  try {
    if (popup) {
      try {
        popup.document.open()
        popup.document.write(prepared.html)
        popup.document.close()
        const unlockPopup = forceDocumentTitle(popup.document, fileTitle)
        await waitForImages(popup.document)
        await new Promise((r) => setTimeout(r, 50))
        forceDocumentTitle(popup.document, fileTitle)

        const printed = waitForPrintEnd([popup, window], PRINT_FALLBACK_MS)
        popup.focus()
        popup.print()
        await printed
        restoreParent()
        cleanupPopup(popup, unlockPopup)
        return
      } catch (e) {
        try {
          popup.close()
        } catch {
          /* ignore */
        }
        console.error(
          '[printHtmlDocument] popup print failed, iframe fallback',
          e
        )
      }
    }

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
    doc.write(prepared.html)
    doc.close()
    await waitForImages(doc)
    await new Promise((r) => setTimeout(r, 50))

    const unlockIframe = forceDocumentTitle(doc, fileTitle)
    forceDocumentTitle(document, fileTitle)

    const printed = waitForPrintEnd([win, window], PRINT_FALLBACK_MS)
    win.focus()
    win.print()
    await printed
    restoreParent()
    unlockIframe()
    iframe.remove()
  } finally {
    prepared.revoke()
  }
}
