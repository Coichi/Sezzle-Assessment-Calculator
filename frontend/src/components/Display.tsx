import type { CalculationState } from '../hooks/useCalculation'
import { formatNumber } from '../lib/number'
import { getOperation, type OperationSpec } from '../lib/operations'

interface DisplayProps {
  spec: OperationSpec
  a: string
  b: string
  state: CalculationState
  onUseResult: () => void
}

const LONG_VALUE = 14

/**
 * The calculator screen. While editing, the main line previews the expression;
 * after a successful calculation the expression moves up and the result takes
 * its place. Results and errors are announced to assistive technology.
 */
export function Display({ spec, a, b, state, onUseResult }: DisplayProps) {
  const isSuccess = state.status === 'success'
  const isLoading = state.status === 'loading'

  const hasInput = a.trim() !== '' || (spec.arity === 2 && b.trim() !== '')
  let expression = ''
  let value = hasInput ? spec.format(a.trim(), b.trim()).trim() : '0'
  if (isSuccess) {
    const { request, result } = state
    const operands = [formatNumber(request.a), request.b === undefined ? '' : formatNumber(request.b)] as const
    expression = `${getOperation(request.operation).format(...operands)} =`
    value = formatNumber(result)
  }

  const valueClass = [
    'display__value',
    !isSuccess && 'display__value--pending',
    value.length > LONG_VALUE && 'display__value--long',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className="display" aria-busy={isLoading}>
      <p className="display__expression" data-testid="display-expression">
        {expression}
      </p>
      <p className={valueClass} data-testid="display-value">
        {value}
      </p>
      {state.status === 'error' && (
        <p className="display__error" role="alert">
          {state.message}
        </p>
      )}
      {isSuccess && (
        <button type="button" className="display__use" onClick={onUseResult}>
          Use result
        </button>
      )}
      <p className="visually-hidden" role="status">
        {isLoading ? 'Calculating…' : isSuccess ? `Result: ${value}` : ''}
      </p>
    </div>
  )
}
