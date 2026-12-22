import { parseOperand } from './number'
import type { OperationSpec } from './operations'

export interface Operands {
  a: number
  b?: number
}

export interface OperandErrors {
  a?: string
  b?: string
}

export type ValidationResult = { ok: true; operands: Operands } | { ok: false; errors: OperandErrors }

/**
 * Checks that the inputs the operation needs are valid numbers. Mathematical
 * rules (division by zero, negative square roots…) are left to the API, which
 * is the single source of truth for them.
 */
export function validateOperands(spec: OperationSpec, a: string, b: string): ValidationResult {
  const first = parseOperand(a)
  if (spec.arity === 1) {
    return first.ok ? { ok: true, operands: { a: first.value } } : { ok: false, errors: { a: first.error } }
  }

  const second = parseOperand(b)
  if (first.ok && second.ok) {
    return { ok: true, operands: { a: first.value, b: second.value } }
  }
  const errors: OperandErrors = {}
  if (!first.ok) errors.a = first.error
  if (!second.ok) errors.b = second.error
  return { ok: false, errors }
}
