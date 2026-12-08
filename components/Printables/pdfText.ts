/**
 * Encoders type Ñ in many ways: Ň Ń Ṅ Ǹ, Cyrillic Й, Greek Η/ῇ, or N + a
 * combining tilde/diaeresis. Fold them all to Ñ/ñ, and drop anything else the
 * PDF's standard fonts (WinAnsi) cannot draw: jsPDF would otherwise switch the
 * whole string to an encoding that renders letter-spaced garbage.
 * (Same fix as district-families' lib/text.ts.)
 */
const ENYE: [RegExp, string][] = [
  [/N[̃͂̈]/g, 'Ñ'],
  [/n[̃͂̈]/g, 'ñ'],
  [/[ŇŃṄǸЙ]|Η͂|ῇ/g, 'Ñ'],
  [/[ňńṅǹй]|ῆ/g, 'ñ'],
  [/[‘’ʼ]/g, "'"],
  [/[“”]/g, '"']
]

export function fixEnye(s: string): string {
  let out = s
  for (const [re, to] of ENYE) out = out.replace(re, to)
  return out.normalize('NFC')
}

/** Text safe for jsPDF's built-in Helvetica (Latin-1). */
export function pdfText(s: string): string {
  // anything still outside Latin-1: keep its base letter (Ā -> A), else drop it
  return fixEnye(s)
    .replace(/\t/g, ' ')
    .replace(/[^\x00-\xff]/g, (ch) =>
      ch.normalize('NFD').replace(/[^\x00-\xff]/g, '')
    )
}
