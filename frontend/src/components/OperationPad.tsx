import { OPERATIONS, type Operation } from '../lib/operations'

interface OperationPadProps {
  selected: Operation
  onSelect: (operation: Operation) => void
}

export function OperationPad({ selected, onSelect }: OperationPadProps) {
  return (
    <div className="pad" role="group" aria-label="Operation">
      {OPERATIONS.map((op) => (
        <button
          key={op.id}
          type="button"
          className="key key--op"
          aria-label={op.label}
          aria-pressed={op.id === selected}
          title={op.label}
          onClick={() => onSelect(op.id)}
        >
          {op.symbol}
        </button>
      ))}
    </div>
  )
}
