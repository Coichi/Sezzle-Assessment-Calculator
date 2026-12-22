import { describe, expect, it } from 'vitest'
import { getOperation } from './operations'
import { validateOperands } from './validation'

const add = getOperation('add')
const sqrt = getOperation('sqrt')

describe('validateOperands', () => {
  it('returns both operands for binary operations', () => {
    expect(validateOperands(add, '2', ' -3.5 ')).toEqual({ ok: true, operands: { a: 2, b: -3.5 } })
  })

  it('reports an error for every invalid operand', () => {
    expect(validateOperands(add, '', 'x')).toEqual({
      ok: false,
      errors: { a: 'Enter a number.', b: 'Enter a valid number, like 42, -3.5 or 1e6.' },
    })
  })

  it('reports only the operand that is invalid', () => {
    expect(validateOperands(add, '1', '')).toStrictEqual({ ok: false, errors: { b: 'Enter a number.' } })
  })

  it('ignores the second input for unary operations', () => {
    expect(validateOperands(sqrt, '16', 'not used')).toEqual({ ok: true, operands: { a: 16 } })
  })

  it('validates the only operand of unary operations', () => {
    expect(validateOperands(sqrt, 'abc', '')).toEqual({
      ok: false,
      errors: { a: 'Enter a valid number, like 42, -3.5 or 1e6.' },
    })
  })

  it('leaves mathematical rules such as division by zero to the API', () => {
    expect(validateOperands(getOperation('divide'), '1', '0')).toEqual({ ok: true, operands: { a: 1, b: 0 } })
    expect(validateOperands(sqrt, '-4', '')).toEqual({ ok: true, operands: { a: -4 } })
  })
})
