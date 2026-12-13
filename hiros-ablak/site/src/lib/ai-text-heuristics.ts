/**
 * Könnyű AI-szöveg heurisztika a karrier szűrő szabad szövegeihez.
 * Nem LLM — flag az e-mailhez; soft signal, nem hard block.
 */

export type AiRisk = "low" | "medium" | "high"

const AI_PHRASES = [
  "fontosnak tartom",
  "proaktív",
  "empatikus",
  "kommunikáció",
  "összefoglalva",
  "első lépésként",
  "biztosítom",
  "megértem a helyzetét",
  "konstruktív",
  "szakmai hozzáállás",
  "prioritást élvez",
  "ügyfélközpontú",
  "optimális megoldás",
  "mindenképpen igyekszem",
  "tiszteletteljes",
  "együttműködő módon",
] as const

export type AiHeuristicInput = {
  texts: string[]
  pastedFieldCount?: number
}

export type AiHeuristicResult = {
  risk: AiRisk
  score: number
  reasons: string[]
  label: string
}

function normalize(s: string): string {
  return s.trim().toLowerCase()
}

export function scoreScreeningFreeText(
  input: AiHeuristicInput,
): AiHeuristicResult {
  const texts = input.texts.map((t) => t.trim()).filter(Boolean)
  const reasons: string[] = []
  let score = 0

  if (texts.length === 0) {
    return {
      risk: "low",
      score: 0,
      reasons: [],
      label: "Alacsony (nincs szabad szöveg)",
    }
  }

  const joined = texts.map(normalize).join("\n")
  let phraseHits = 0
  for (const p of AI_PHRASES) {
    if (joined.includes(p)) phraseHits += 1
  }
  if (phraseHits >= 1) {
    score += phraseHits * 2
    reasons.push(`Sablon fordulatok: ${phraseHits}`)
  }

  const longCount = texts.filter((t) => t.length >= 180).length
  if (longCount >= 1) {
    score += longCount * 2
    reasons.push(`Hosszú válasz(ok) a limit közelében: ${longCount}`)
  }

  const paraCount = texts.filter((t) => (t.match(/\n/g) || []).length >= 2)
    .length
  if (paraCount >= 1) {
    score += 2
    reasons.push("Több bekezdéses / esszé-szerű szerkezet")
  }

  if (texts.length >= 2) {
    const lens = texts.map((t) => t.length)
    const avg = lens.reduce((a, b) => a + b, 0) / lens.length
    const similar = lens.every((l) => Math.abs(l - avg) <= 25 && l >= 80)
    if (similar) {
      score += 3
      reasons.push("Több mező nagyon hasonló hosszúságú")
    }
  }

  const pasted = input.pastedFieldCount ?? 0
  if (pasted >= 1) {
    score += pasted * 2
    reasons.push(`Beillesztés jelezve: ${pasted} mező`)
  }

  let risk: AiRisk = "low"
  if (score >= 7) risk = "high"
  else if (score >= 3) risk = "medium"

  const label =
    risk === "high"
      ? `Magas gyanú (score ${score})`
      : risk === "medium"
        ? `Közepes gyanú (score ${score})`
        : `Alacsony (score ${score})`

  return { risk, score, reasons, label }
}
