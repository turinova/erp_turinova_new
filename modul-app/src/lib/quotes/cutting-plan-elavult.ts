/**
 * Kiadás előtt: a mentett terv fingerprintje egyezzen a mostani tételekével.
 * Eltérésnél a terv elavult, nem mehet ki gépre.
 */

export function elavultGepTervUzenet(gepNev: string): string {
  const nev = gepNev.trim() || 'gép'
  return `A(z) ${nev} terve elavult — nyisd meg és optimalizáld újra.`
}

/** null = a terv a mostani tételekre készült. */
export function elavultTervKiadaskor(
  mentettFingerprint: string,
  aktualisFingerprint: string,
  gepNev: string
): string | null {
  if (mentettFingerprint && mentettFingerprint === aktualisFingerprint) return null
  return elavultGepTervUzenet(gepNev)
}
