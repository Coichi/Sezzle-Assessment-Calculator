import { useRef, useState, type FormEvent } from 'react'
import type { CalculatorApi } from '../api/client'
import { useCalculation } from '../hooks/useCalculation'
import { toInputString } from '../lib/number'
import { getOperation, type Operation } from '../lib/operations'
import { validateOperands, type OperandErrors } from '../lib/validation'
import { Display } from './Display'
import { NumberField } from './NumberField'
import { OperationPad } from './OperationPad'

interface CalculatorProps {
  api: CalculatorApi
}

type Field = 'a' | 'b'

export function Calculator({ api }: CalculatorProps) {
  const [operation, setOperation] = useState<Operation>('add')
  const [values, setValues] = useState<Record<Field, string>>({ a: '', b: '' })
  const [errors, setErrors] = useState<OperandErrors>({})
  const { state, calculate, reset } = useCalculation(api)
  const firstInput = useRef<HTMLInputElement>(null)
  const secondInput = useRef<HTMLInputElement>(null)

  const spec = getOperation(operation)
  const isLoading = state.status === 'loading'

  // Any edit invalidates the shown result and cancels a request in flight.
  function updateField(field: Field, value: string) {
    setValues((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: undefined }))
    reset()
  }

  function selectOperation(next: Operation) {
    setOperation(next)
    setErrors({})
    reset()
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const validation = validateOperands(spec, values.a, values.b)
    if (!validation.ok) {
      setErrors(validation.errors)
      ;(validation.errors.a ? firstInput : secondInput).current?.focus()
      return
    }
    setErrors({})
    void calculate({ operation, ...validation.operands })
  }

  function clearAll() {
    setValues({ a: '', b: '' })
    setErrors({})
    reset()
    firstInput.current?.focus()
  }

  // Chain calculations: the result becomes the first operand.
  function continueFromResult() {
    if (state.status !== 'success') return
    setValues({ a: toInputString(state.result), b: '' })
    setErrors({})
    reset()
    ;(spec.arity === 2 ? secondInput : firstInput).current?.focus()
  }

  return (
    <section className="calculator" aria-label="Calculator">
      <Display spec={spec} a={values.a} b={values.b} state={state} onUseResult={continueFromResult} />

      <form className="calculator__form" onSubmit={handleSubmit} noValidate>
        <div className={spec.arity === 2 ? 'fields' : 'fields fields--single'}>
          <NumberField
            ref={firstInput}
            id="operand-a"
            label={spec.operandLabels[0]}
            value={values.a}
            error={errors.a}
            onChange={(value) => updateField('a', value)}
          />
          {spec.arity === 2 && (
            <NumberField
              ref={secondInput}
              id="operand-b"
              label={spec.operandLabels[1]}
              value={values.b}
              error={errors.b}
              onChange={(value) => updateField('b', value)}
            />
          )}
        </div>

        <OperationPad selected={operation} onSelect={selectOperation} />

        <div className="actions">
          <button type="button" className="key key--clear" aria-label="Clear all" onClick={clearAll}>
            AC
          </button>
          <button type="submit" className="key key--equals" aria-label="Calculate" disabled={isLoading}>
            {isLoading ? <span className="spinner" aria-hidden="true" /> : '='}
          </button>
        </div>
      </form>
    </section>
  )
}
