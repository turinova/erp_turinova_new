/**
 * Egységes darabfelirat: szabástérkép UI + munkalap PDF ugyanebből a tervből rajzol.
 * Méretek a rajz irányában (elhelyezett szel × mag), tételszám + megjegyzés-csillag.
 */

/** Munkalap fekvő / álló tábla léptéke (mm nyomtatás : mm tábla). */
export const FELIRAT_FEKVO_M = 17.2
export const FELIRAT_ALLO_M = 12.8

export type PieceLabelMode = 'full' | 'inline' | 'number' | 'hidden'

export type PieceLabelInput = {
  /** Elhelyezett darab szélessége a rajzon (mm). */
  drawWMm: number
  /** Elhelyezett darab magassága a rajzon (mm). */
  drawHMm: number
  szam: number
  megjegyzes?: string | null
  /**
   * Munkalap nyomtatási lépték (FEKVO≈17.2 / ALLO≈12.8).
   * A küszöbök és betűméretek ehhez igazodnak; UI-n is ezt használd, majd px-min.
   */
  M: number
}

/** SVG / tábla mm-ben (1 egység = 1 mm a táblán). */
export type PieceLabelPlan = {
  mode: PieceLabelMode
  szam: number
  csillag: boolean
  numberText: string
  /** Rajz irány: alsó él = drawW, bal él = drawH. */
  edgeW: string
  edgeH: string
  /** Teljes elrendezés betűi (tábla mm). */
  fontNumberMm: number
  fontEdgeMm: number
  /** number szöveg középpontja a darab bal-felső sarkához képest. */
  numberCx: number
  numberCy: number
  edgeWCx: number
  edgeWCy: number
  edgeHCx: number
  edgeHCy: number
  /** Keskeny darab: egy sorban szám + méret. */
  inlineRotate: boolean
  inlineFontMm: number
  inlineDims: string
  numberOnlyRotate: boolean
  numberOnlyFontMm: number
}

/** Maradék / hulladék felirat — mindig egész mm. */
export function szEgeszMm(n: number): string {
  return String(Math.floor(n + 1e-9))
}

export function hasMegjegyzesCsillag(megjegyzes?: string | null): boolean {
  const m = (megjegyzes ?? '').trim()
  return Boolean(m) && m !== '-'
}

/**
 * Felirat-terv a munkalap `darab()` küszöbeivel (SVG egység = mm/M).
 * Ugyanaz a fokozatos elhagyás: full → inline → number → hidden.
 */
export function planPieceLabel(input: PieceLabelInput): PieceLabelPlan {
  const M = Math.max(input.M, 1e-6)
  const w = input.drawWMm / M
  const h = input.drawHMm / M
  const csillag = hasMegjegyzesCsillag(input.megjegyzes)
  const numberText = `${input.szam}${csillag ? '*' : ''}`
  const edgeW = szEgeszMm(input.drawWMm)
  const edgeH = szEgeszMm(input.drawHMm)
  const base: Omit<
    PieceLabelPlan,
    | 'mode'
    | 'fontNumberMm'
    | 'fontEdgeMm'
    | 'numberCx'
    | 'numberCy'
    | 'edgeWCx'
    | 'edgeWCy'
    | 'edgeHCx'
    | 'edgeHCy'
    | 'inlineRotate'
    | 'inlineFontMm'
    | 'inlineDims'
    | 'numberOnlyRotate'
    | 'numberOnlyFontMm'
  > = {
    szam: input.szam,
    csillag,
    numberText,
    edgeW,
    edgeH
  }

  // Teljes: szám középen + élméretek. h≥13 SVG ≈ klasszikus; h≥7.2 ≈ 130 mm @ FEKVO.
  if (w >= 15 && h >= 7.2) {
    const tall = h >= 13
    const fontSvg = Math.min(tall ? 5.4 : 4.2, h * 0.32)
    const edgeSvg = tall ? 2.9 : Math.min(2.35, h * 0.22)
    const numDy = tall ? 0.8 : 0.35
    const edgePad = tall ? 3.2 : Math.max(1.8, edgeSvg * 0.95)
    return {
      ...base,
      mode: 'full',
      fontNumberMm: fontSvg * M,
      fontEdgeMm: edgeSvg * M,
      numberCx: (w / 2 + (tall ? 1 : 0.4)) * M,
      numberCy: (h / 2 - numDy) * M,
      edgeWCx: (w / 2) * M,
      edgeWCy: (h - edgePad) * M,
      edgeHCx: edgePad * M,
      edgeHCy: (h / 2) * M,
      inlineRotate: false,
      inlineFontMm: 0,
      inlineDims: '',
      numberOnlyRotate: false,
      numberOnlyFontMm: 0
    }
  }

  const all = h > w
  const [hosszu, rovid] = all ? [h, w] : [w, h]
  const inlineDims = all ? `${edgeH}×${edgeW}` : `${edgeW}×${edgeH}`
  const m = Math.min(
    2.9,
    (rovid - 0.4) * 0.8,
    hosszu / ((numberText.length + edgeW.length + edgeH.length + 3) * 0.56)
  )
  if (m >= 1.75) {
    return {
      ...base,
      mode: 'inline',
      fontNumberMm: 0,
      fontEdgeMm: 0,
      numberCx: (w / 2) * M,
      numberCy: (h / 2) * M,
      edgeWCx: 0,
      edgeWCy: 0,
      edgeHCx: 0,
      edgeHCy: 0,
      inlineRotate: all,
      inlineFontMm: m * M,
      inlineDims,
      numberOnlyRotate: all,
      numberOnlyFontMm: 0
    }
  }

  const nFont = Math.min(2.6, rovid * 0.75, hosszu * 0.5)
  if (nFont >= 1.2) {
    return {
      ...base,
      mode: 'number',
      fontNumberMm: 0,
      fontEdgeMm: 0,
      numberCx: (w / 2) * M,
      numberCy: (h / 2) * M,
      edgeWCx: 0,
      edgeWCy: 0,
      edgeHCx: 0,
      edgeHCy: 0,
      inlineRotate: false,
      inlineFontMm: 0,
      inlineDims: '',
      numberOnlyRotate: all,
      numberOnlyFontMm: nFont * M
    }
  }

  return {
    ...base,
    mode: 'hidden',
    fontNumberMm: 0,
    fontEdgeMm: 0,
    numberCx: (w / 2) * M,
    numberCy: (h / 2) * M,
    edgeWCx: 0,
    edgeWCy: 0,
    edgeHCx: 0,
    edgeHCy: 0,
    inlineRotate: false,
    inlineFontMm: 0,
    inlineDims: '',
    numberOnlyRotate: false,
    numberOnlyFontMm: 0
  }
}

const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/**
 * Munkalap SVG fragmentum — fekete-fehér, a darab rect-je nélkül
 * (a hívó rajzolja a keretet). Koordináták: nyomtatási SVG (már /M).
 */
export function renderPieceLabelSvg(
  plan: PieceLabelPlan,
  opts: { x: number; y: number; M: number; fill?: string }
): string {
  const { x, y, M } = opts
  const fill = opts.fill ?? '#000'
  const ki: string[] = []
  const t = (
    tx: number,
    ty: number,
    s: string,
    m: number,
    fordul = false,
    vastag = false
  ) =>
    ki.push(
      `<text x="${tx.toFixed(2)}" y="${ty.toFixed(2)}" font-size="${m.toFixed(2)}" fill="${fill}" text-anchor="middle" dominant-baseline="central"${vastag ? ' font-weight="700"' : ''}${fordul ? ` transform="rotate(-90 ${tx.toFixed(2)} ${ty.toFixed(2)})"` : ''}>${s}</text>`
    )

  if (plan.mode === 'full') {
    t(x + plan.numberCx / M, y + plan.numberCy / M, esc(plan.numberText), plan.fontNumberMm / M, false, true)
    t(x + plan.edgeWCx / M, y + plan.edgeWCy / M, esc(plan.edgeW), plan.fontEdgeMm / M)
    t(x + plan.edgeHCx / M, y + plan.edgeHCy / M, esc(plan.edgeH), plan.fontEdgeMm / M, true)
    return ki.join('')
  }
  if (plan.mode === 'inline') {
    const s = `<tspan font-weight="700">${esc(plan.numberText)}</tspan>  ${esc(plan.inlineDims)}`
    t(x + plan.numberCx / M, y + plan.numberCy / M, s, plan.inlineFontMm / M, plan.inlineRotate)
    return ki.join('')
  }
  if (plan.mode === 'number') {
    t(
      x + plan.numberCx / M,
      y + plan.numberCy / M,
      esc(plan.numberText),
      plan.numberOnlyFontMm / M,
      plan.numberOnlyRotate,
      true
    )
    return ki.join('')
  }
  return ''
}

export type PieceTooltipInfo = {
  szam: number
  hossz: number
  szel: number
  megjegyzes?: string | null
  el1?: string | null
  el1Nev?: string | null
  el2?: string | null
  el2Nev?: string | null
}

/** Tooltip: tétel, hossz × szél, élzárás, megjegyzés. */
export function pieceTooltipText(info: PieceTooltipInfo): string {
  const lines: string[] = [
    `Tétel ${info.szam}${hasMegjegyzesCsillag(info.megjegyzes) ? '*' : ''}`,
    `${szEgeszMm(info.hossz)} × ${szEgeszMm(info.szel)} mm`
  ]
  const elek = [
    [info.el1, info.el1Nev],
    [info.el2, info.el2Nev]
  ].filter(([e]) => {
    const m = /^(\d)-(\d)$/.exec((e ?? '').trim())
    return m ? Number(m[1]) + Number(m[2]) > 0 : Boolean((e ?? '').trim())
  })
  if (elek.length) {
    const kod = elek.map(([e]) => (e ?? '').trim()).join(' + ')
    const nev = elek
      .map(([, n]) => (n ?? '').trim() || '?')
      .join(' + ')
    lines.push(`Élzárás ${kod}${nev ? ` · ${nev}` : ''}`)
  }
  const mj = (info.megjegyzes ?? '').trim()
  if (mj && mj !== '-') lines.push(mj)
  return lines.join('\n')
}
