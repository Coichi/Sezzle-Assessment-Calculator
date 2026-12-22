import type { Ref } from 'react'
import { toggleSign } from '../lib/number'

interface NumberFieldProps {
  id: string
  label: string
  value: string
  error?: string
  onChange: (value: string) => void
  ref?: Ref<HTMLInputElement>
}

/**
 * A labelled numeric text input. It uses type="text" with inputMode="decimal"
 * rather than type="number", which silently empties invalid input and lacks a
 * minus key on some mobile keyboards; the ± button covers the latter.
 */
export function NumberField({ id, label, value, error, onChange, ref }: NumberFieldProps) {
  const errorId = `${id}-error`

  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <div className="field__control" data-invalid={error ? 'true' : undefined}>
        <input
          ref={ref}
          id={id}
          className="field__input"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          placeholder="0"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
        />
        <button
          type="button"
          className="field__sign"
          aria-label={`Toggle sign of ${label.toLowerCase()}`}
          // Keep focus (and the mobile keyboard) on the input while toggling.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onChange(toggleSign(value))}
        >
          ±
        </button>
      </div>
      {error && (
        <p id={errorId} className="field__error">
          {error}
        </p>
      )}
    </div>
  )
}
