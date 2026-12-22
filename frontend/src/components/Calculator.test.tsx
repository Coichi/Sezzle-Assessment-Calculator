import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApiError, type CalculatorApi } from '../api/client'
import type { Operation } from '../lib/operations'
import { Calculator } from './Calculator'

function renderCalculator(impl: CalculatorApi['calculate'] = () => Promise.resolve(0)) {
  const calculate = vi.fn<CalculatorApi['calculate']>(impl)
  const user = userEvent.setup()
  render(<Calculator api={{ calculate }} />)
  return { calculate, user }
}

const inputs = () => screen.getAllByRole('textbox')
const equalsKey = () => screen.getByRole('button', { name: 'Calculate' })
const displayValue = () => screen.getByTestId('display-value')
const displayExpression = () => screen.getByTestId('display-expression')
const announcement = () => screen.getByRole('status')

async function enter(user: ReturnType<typeof userEvent.setup>, a: string, b?: string) {
  const [first, second] = inputs()
  await user.clear(first)
  if (a) await user.type(first, a)
  if (second && b !== undefined) {
    await user.clear(second)
    if (b) await user.type(second, b)
  }
}

describe('Calculator', () => {
  it('starts with Add selected and an empty display', () => {
    renderCalculator()

    expect(screen.getByRole('button', { name: 'Add' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Divide' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByLabelText('First number')).toHaveValue('')
    expect(screen.getByLabelText('Second number')).toHaveValue('')
    expect(displayValue()).toHaveTextContent('0')
    expect(displayExpression()).toBeEmptyDOMElement()
  })

  it('sends the operands to the API and shows the result', async () => {
    const { calculate, user } = renderCalculator(() => Promise.resolve(19))

    await enter(user, '12', '7')
    expect(displayValue()).toHaveTextContent('12 + 7') // live preview
    await user.click(equalsKey())

    expect(calculate).toHaveBeenCalledWith({ operation: 'add', a: 12, b: 7 }, expect.any(AbortSignal))
    await waitFor(() => expect(announcement()).toHaveTextContent('Result: 19'))
    expect(displayValue()).toHaveTextContent('19')
    expect(displayExpression()).toHaveTextContent('12 + 7 =')
  })

  it.each<[string, Operation, string, string, number, string, string]>([
    ['Subtract', 'subtract', '10', '4', 6, '10 − 4 =', '6'],
    ['Multiply', 'multiply', '-3', '2.5', -7.5, '-3 × 2.5 =', '-7.5'],
    ['Divide', 'divide', '1', '4', 0.25, '1 ÷ 4 =', '0.25'],
    ['Power', 'power', '2', '10', 1024, '2 ^ 10 =', '1,024'],
    ['Percentage', 'percentage', '15', '200', 30, '15% of 200 =', '30'],
  ])('performs %s through the API', async (label, operation, a, b, result, expression, shown) => {
    const { calculate, user } = renderCalculator(() => Promise.resolve(result))

    await user.click(screen.getByRole('button', { name: label }))
    expect(screen.getByRole('button', { name: label })).toHaveAttribute('aria-pressed', 'true')
    await enter(user, a, b)
    await user.click(equalsKey())

    expect(calculate).toHaveBeenCalledWith({ operation, a: Number(a), b: Number(b) }, expect.any(AbortSignal))
    await waitFor(() => expect(displayExpression()).toHaveTextContent(expression))
    expect(announcement()).toHaveTextContent(`Result: ${shown}`)
  })

  it('uses a single input for square root', async () => {
    const { calculate, user } = renderCalculator(() => Promise.resolve(4))

    await user.click(screen.getByRole('button', { name: 'Square root' }))
    expect(inputs()).toHaveLength(1)
    await user.type(screen.getByLabelText('Number'), '16')
    await user.click(equalsKey())

    expect(calculate).toHaveBeenCalledWith({ operation: 'sqrt', a: 16 }, expect.any(AbortSignal))
    expect(calculate.mock.calls[0][0]).not.toHaveProperty('b')
    await waitFor(() => expect(displayExpression()).toHaveTextContent('√16 ='))
    expect(displayValue()).toHaveTextContent('4')
  })

  it('submits with the Enter key', async () => {
    const { calculate, user } = renderCalculator(() => Promise.resolve(5))

    await user.type(inputs()[0], '2')
    await user.type(inputs()[1], '3{Enter}')

    expect(calculate).toHaveBeenCalledOnce()
  })

  describe('validation', () => {
    it('requires both numbers and never calls the API with invalid input', async () => {
      const { calculate, user } = renderCalculator()

      await user.click(equalsKey())

      expect(calculate).not.toHaveBeenCalled()
      const [first, second] = inputs()
      expect(first).toHaveAttribute('aria-invalid', 'true')
      expect(first).toHaveAccessibleDescription('Enter a number.')
      expect(second).toHaveAccessibleDescription('Enter a number.')
      expect(first).toHaveFocus()
    })

    it('rejects text that is not a number', async () => {
      const { calculate, user } = renderCalculator()

      await enter(user, '12abc', '2')
      await user.click(equalsKey())

      expect(calculate).not.toHaveBeenCalled()
      expect(inputs()[0]).toHaveAccessibleDescription('Enter a valid number, like 42, -3.5 or 1e6.')
      expect(inputs()[1]).not.toHaveAttribute('aria-invalid')
    })

    it('focuses the second input when only it is invalid', async () => {
      const { user } = renderCalculator()

      await enter(user, '1', '')
      await user.click(equalsKey())

      expect(inputs()[1]).toHaveFocus()
      expect(inputs()[0]).not.toHaveAttribute('aria-invalid')
    })

    it('clears a field error as soon as the user edits that field', async () => {
      const { user } = renderCalculator()

      await user.click(equalsKey())
      await user.type(inputs()[0], '5')

      expect(inputs()[0]).not.toHaveAttribute('aria-invalid')
      expect(inputs()[1]).toHaveAttribute('aria-invalid', 'true')
    })

    it('clears errors when switching operation', async () => {
      const { user } = renderCalculator()

      await user.click(equalsKey())
      await user.click(screen.getByRole('button', { name: 'Multiply' }))

      expect(screen.queryByText('Enter a number.')).not.toBeInTheDocument()
    })
  })

  describe('request lifecycle', () => {
    it('shows a loading state while waiting for the API', async () => {
      let resolve!: (value: number) => void
      const { user } = renderCalculator(() => new Promise((res) => (resolve = res)))

      await enter(user, '2', '3')
      await user.click(equalsKey())

      expect(equalsKey()).toBeDisabled()
      expect(announcement()).toHaveTextContent('Calculating…')

      resolve(5)
      await waitFor(() => expect(equalsKey()).toBeEnabled())
      expect(displayValue()).toHaveTextContent('5')
    })

    it('shows API errors without losing the input, and recovers on retry', async () => {
      const { calculate, user } = renderCalculator()
      calculate.mockRejectedValueOnce(new ApiError('division by zero is undefined', 'division_by_zero', 422))

      await user.click(screen.getByRole('button', { name: 'Divide' }))
      await enter(user, '1', '0')
      await user.click(equalsKey())

      expect(await screen.findByRole('alert')).toHaveTextContent("Can't divide by zero.")
      expect(inputs()[0]).toHaveValue('1')
      expect(inputs()[1]).toHaveValue('0')
      expect(equalsKey()).toBeEnabled()

      calculate.mockResolvedValueOnce(0.5)
      await enter(user, '1', '2')
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      await user.click(equalsKey())
      await waitFor(() => expect(displayValue()).toHaveTextContent('0.5'))
    })

    it('explains when the API cannot be reached', async () => {
      const { user } = renderCalculator(() => Promise.reject(new ApiError('offline', 'network_error')))

      await enter(user, '1', '2')
      await user.click(equalsKey())

      expect(await screen.findByRole('alert')).toHaveTextContent(/Can't reach the calculator service/)
      expect(equalsKey()).toBeEnabled()
    })

    it('never gets stuck on an unexpected error', async () => {
      const { user } = renderCalculator(() => Promise.reject(new Error('boom')))

      await enter(user, '1', '2')
      await user.click(equalsKey())

      expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong. Please try again.')
      expect(equalsKey()).toBeEnabled()
    })

    it('ignores a slow response once the input has changed', async () => {
      let resolve!: (value: number) => void
      const { calculate, user } = renderCalculator(() => new Promise((res) => (resolve = res)))

      await enter(user, '2', '3')
      await user.click(equalsKey())
      await user.type(inputs()[1], '0')
      resolve(99)

      const signal = calculate.mock.calls[0][1]
      expect(signal?.aborted).toBe(true)
      await waitFor(() => expect(equalsKey()).toBeEnabled())
      expect(displayValue()).toHaveTextContent('2 + 30')
      expect(displayValue()).not.toHaveTextContent('99')
    })
  })

  describe('display', () => {
    it('goes back to the live preview when an input changes after a result', async () => {
      const { user } = renderCalculator(() => Promise.resolve(19))

      await enter(user, '12', '7')
      await user.click(equalsKey())
      await waitFor(() => expect(displayValue()).toHaveTextContent('19'))
      await user.type(inputs()[0], '3')

      expect(displayValue()).toHaveTextContent('123 + 7')
      expect(displayExpression()).toBeEmptyDOMElement()
      expect(announcement()).toBeEmptyDOMElement()
    })

    it('rounds away floating-point noise and groups digits', async () => {
      const { calculate, user } = renderCalculator()
      calculate.mockResolvedValueOnce(0.1 + 0.2).mockResolvedValueOnce(1234567.5)

      await enter(user, '0.1', '0.2')
      await user.click(equalsKey())
      await waitFor(() => expect(displayValue()).toHaveTextContent(/^0\.3$/))

      await enter(user, '1234567', '0.5')
      await user.click(equalsKey())
      await waitFor(() => expect(displayValue()).toHaveTextContent('1,234,567.5'))
    })

    it('shrinks long results to fit', async () => {
      const { user } = renderCalculator(() => Promise.resolve(123456789012345))

      await enter(user, '123456789012345', '1')
      await user.click(equalsKey())

      await waitFor(() => expect(displayValue()).toHaveTextContent('123,456,789,012,345'))
      expect(displayValue()).toHaveClass('display__value--long')
    })
  })

  describe('controls', () => {
    it('"Use result" carries the result into the first input', async () => {
      const { user } = renderCalculator(() => Promise.resolve(19))

      await enter(user, '12', '7')
      await user.click(equalsKey())
      await user.click(await screen.findByRole('button', { name: 'Use result' }))

      expect(inputs()[0]).toHaveValue('19')
      expect(inputs()[1]).toHaveValue('')
      expect(inputs()[1]).toHaveFocus()
      expect(displayValue()).toHaveTextContent('19 +')
    })

    it('"Use result" focuses the only input of a unary operation', async () => {
      const { user } = renderCalculator(() => Promise.resolve(3))

      await user.click(screen.getByRole('button', { name: 'Square root' }))
      await enter(user, '9')
      await user.click(equalsKey())
      await user.click(await screen.findByRole('button', { name: 'Use result' }))

      expect(inputs()[0]).toHaveValue('3')
      expect(inputs()[0]).toHaveFocus()
    })

    it('AC clears inputs, errors and the result', async () => {
      const { user } = renderCalculator(() => Promise.resolve(5))

      await enter(user, '2', '3')
      await user.click(equalsKey())
      await waitFor(() => expect(displayValue()).toHaveTextContent('5'))
      await user.click(screen.getByRole('button', { name: 'Clear all' }))

      expect(inputs()[0]).toHaveValue('')
      expect(inputs()[1]).toHaveValue('')
      expect(displayValue()).toHaveTextContent('0')
      expect(inputs()[0]).toHaveFocus()
    })

    it('± toggles the sign of an input', async () => {
      const { user } = renderCalculator()
      const toggle = screen.getByRole('button', { name: 'Toggle sign of first number' })

      await user.type(inputs()[0], '5')
      await user.click(toggle)
      expect(inputs()[0]).toHaveValue('-5')
      await user.click(toggle)
      expect(inputs()[0]).toHaveValue('5')
    })

    it('switching operation clears a previous result', async () => {
      const { user } = renderCalculator(() => Promise.resolve(5))

      await enter(user, '2', '3')
      await user.click(equalsKey())
      await waitFor(() => expect(displayValue()).toHaveTextContent('5'))
      await user.click(screen.getByRole('button', { name: 'Multiply' }))

      expect(displayValue()).toHaveTextContent('2 × 3')
      expect(screen.getByRole('button', { name: 'Add' })).toHaveAttribute('aria-pressed', 'false')
    })
  })
})
