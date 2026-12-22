import { describe, expect, it } from 'vitest'
import { getOperation, OPERATIONS, type Operation } from './operations'

describe('OPERATIONS', () => {
  it('matches the operations exposed by the Go API', () => {
    expect(OPERATIONS.map((op) => op.id)).toEqual([
      'add',
      'subtract',
      'multiply',
      'divide',
      'power',
      'sqrt',
      'percentage',
    ])
  })

  it('has one input label per operand', () => {
    for (const op of OPERATIONS) {
      expect(op.operandLabels).toHaveLength(op.arity)
    }
  })

  it.each<[Operation, string, string, string]>([
    ['add', '2', '3', '2 + 3'],
    ['subtract', '2', '-3', '2 − (-3)'],
    ['multiply', '-4', '5', '-4 × 5'],
    ['divide', '8', '2', '8 ÷ 2'],
    ['power', '-2', '3', '(-2) ^ 3'],
    ['sqrt', '-4', '', '√(-4)'],
    ['percentage', '15', '200', '15% of 200'],
  ])('formats %s expressions', (id, a, b, expected) => {
    expect(getOperation(id).format(a, b)).toBe(expected)
  })
})

describe('getOperation', () => {
  it('throws for an unknown operation', () => {
    expect(() => getOperation('modulo' as Operation)).toThrow('Unknown operation: modulo')
  })
})
