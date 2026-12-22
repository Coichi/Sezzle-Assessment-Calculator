// Plain decimal or scientific notation: 42, -3.5, .5, 5., +7, 1e6, 2.5E-3.
// Deliberately stricter than Number(), which also accepts "0x10", "Infinity" and "".
const NUMBER_PATTERN = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i

export type ParseResult = { ok: true; value: number } | { ok: false; error: string }

/** Parses user input into a finite number, or explains why it can't. */
export function parseOperand(input: string): ParseResult {
  const text = input.trim()
  if (text === '') {
    return { ok: false, error: 'Enter a number.' }
  }
  if (!NUMBER_PATTERN.test(text)) {
    return { ok: false, error: 'Enter a valid number, like 42, -3.5 or 1e6.' }
  }
  const value = Number(text)
  if (!Number.isFinite(value)) {
    return { ok: false, error: 'That number is too large.' }
  }
  return { ok: true, value }
}

/** Flips the sign of the number being typed ("5" ⇄ "-5"). */
export function toggleSign(input: string): string {
  const text = input.trim()
  if (text.startsWith('-')) return text.slice(1)
  if (text.startsWith('+')) return `-${text.slice(1)}`
  return `-${text}`
}

// 15 significant digits is the most a float64 can always represent exactly,
// so rounding to it hides binary noise: 0.1 + 0.2 displays as 0.3.
const SIGNIFICANT_DIGITS = 15
const plain = new Intl.NumberFormat('en-US', { maximumSignificantDigits: SIGNIFICANT_DIGITS })
const scientific = new Intl.NumberFormat('en-US', {
  maximumSignificantDigits: SIGNIFICANT_DIGITS,
  notation: 'scientific',
})

/** Formats a result for display: digit grouping, scientific notation for extremes. */
export function formatNumber(value: number): string {
  if (value === 0) return '0' // also covers -0
  const magnitude = Math.abs(value)
  if (magnitude >= 1e15 || magnitude < 1e-6) {
    return scientific.format(value).replace('E', 'e')
  }
  return plain.format(value)
}

/** Converts a result back into text the inputs accept (no digit grouping). */
export function toInputString(value: number): string {
  return String(Number(value.toPrecision(SIGNIFICANT_DIGITS)))
}
