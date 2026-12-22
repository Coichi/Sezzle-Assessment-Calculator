/** Operations supported by the Go API; each maps to POST /api/v1/{id}. */
export type Operation = 'add' | 'subtract' | 'multiply' | 'divide' | 'power' | 'sqrt' | 'percentage'

type Arity =
  | { readonly arity: 1; readonly operandLabels: readonly [string] }
  | { readonly arity: 2; readonly operandLabels: readonly [string, string] }

export type OperationSpec = Arity & {
  readonly id: Operation
  /** Accessible name of the key, e.g. "Add". */
  readonly label: string
  /** Glyph shown on the key. */
  readonly symbol: string
  /** Renders an expression such as "2 + 3" from operand text. */
  readonly format: (a: string, b: string) => string
}

/** Wraps negative operands in parentheses so "2 − -3" reads as "2 − (-3)". */
const wrap = (operand: string) => (operand.startsWith('-') ? `(${operand})` : operand)

export const OPERATIONS: readonly OperationSpec[] = [
  {
    id: 'add',
    label: 'Add',
    symbol: '+',
    arity: 2,
    operandLabels: ['First number', 'Second number'],
    format: (a, b) => `${a} + ${wrap(b)}`,
  },
  {
    id: 'subtract',
    label: 'Subtract',
    symbol: '−',
    arity: 2,
    operandLabels: ['First number', 'Second number'],
    format: (a, b) => `${a} − ${wrap(b)}`,
  },
  {
    id: 'multiply',
    label: 'Multiply',
    symbol: '×',
    arity: 2,
    operandLabels: ['First number', 'Second number'],
    format: (a, b) => `${a} × ${wrap(b)}`,
  },
  {
    id: 'divide',
    label: 'Divide',
    symbol: '÷',
    arity: 2,
    operandLabels: ['Dividend', 'Divisor'],
    format: (a, b) => `${a} ÷ ${wrap(b)}`,
  },
  {
    id: 'power',
    label: 'Power',
    symbol: 'xʸ',
    arity: 2,
    operandLabels: ['Base', 'Exponent'],
    format: (a, b) => `${wrap(a)} ^ ${wrap(b)}`,
  },
  {
    id: 'sqrt',
    label: 'Square root',
    symbol: '√x',
    arity: 1,
    operandLabels: ['Number'],
    format: (a) => `√${wrap(a)}`,
  },
  {
    id: 'percentage',
    label: 'Percentage',
    symbol: '%',
    arity: 2,
    operandLabels: ['Percent', 'Of number'],
    format: (a, b) => `${a}% of ${wrap(b)}`,
  },
]

export function getOperation(id: Operation): OperationSpec {
  const spec = OPERATIONS.find((op) => op.id === id)
  if (!spec) throw new Error(`Unknown operation: ${id}`)
  return spec
}
