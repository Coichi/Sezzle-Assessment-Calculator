import { describe, expect, it } from 'vitest'
import { formatNumber, parseOperand, toInputString, toggleSign } from './number'

describe('parseOperand', () => {
  it.each([
    ['42', 42],
    ['-3.5', -3.5],
    ['+7', 7],
    ['.5', 0.5],
    ['5.', 5],
    ['0', 0],
    ['1e6', 1e6],
    ['2.5E-3', 0.0025],
    ['  12  ', 12],
    ['1e-400', 0], // underflows to zero, which is still a valid number
  ])('accepts %j', (input, expected) => {
    expect(parseOperand(input)).toEqual({ ok: true, value: expected })
  })

  it.each(['', '   '])('requires a value (%j)', (input) => {
    expect(parseOperand(input)).toEqual({ ok: false, error: 'Enter a number.' })
  })

  it.each(['abc', '1.2.3', '1,000', '0x10', 'Infinity', 'NaN', '--5', '1e', 'e5', '.', '-', '5 5', '½'])(
    'rejects %j',
    (input) => {
      expect(parseOperand(input)).toEqual({ ok: false, error: 'Enter a valid number, like 42, -3.5 or 1e6.' })
    },
  )

  it.each(['1e400', '-1e400'])('rejects %j as out of range', (input) => {
    expect(parseOperand(input)).toEqual({ ok: false, error: 'That number is too large.' })
  })
})

describe('toggleSign', () => {
  it.each([
    ['5', '-5'],
    ['-5', '5'],
    ['+5', '-5'],
    [' 3.2 ', '-3.2'],
    ['', '-'],
    ['-', ''],
  ])('%j → %j', (input, expected) => {
    expect(toggleSign(input)).toBe(expected)
  })
})

describe('formatNumber', () => {
  it.each([
    [0, '0'],
    [-0, '0'],
    [5, '5'],
    [-42.5, '-42.5'],
    [0.1 + 0.2, '0.3'],
    [1 / 3, '0.333333333333333'],
    [1234567.891, '1,234,567.891'],
    [123456789012345, '123,456,789,012,345'],
    [0.000001, '0.000001'],
    [1e15, '1e15'],
    [-2.5e21, '-2.5e21'],
    [1.5e-7, '1.5e-7'],
  ])('%d → %j', (value, expected) => {
    expect(formatNumber(value)).toBe(expected)
  })
})

describe('toInputString', () => {
  it.each([
    [19, '19'],
    [-42, '-42'],
    [0.1 + 0.2, '0.3'],
    [1234567.5, '1234567.5'],
    [1e21, '1e+21'],
  ])('%d → %j', (value, expected) => {
    expect(toInputString(value)).toBe(expected)
  })

  it('produces text that parseOperand accepts', () => {
    for (const value of [19, -0.5, 1 / 3, 1e21, 2.5e-9]) {
      expect(parseOperand(toInputString(value)).ok).toBe(true)
    }
  })
})
