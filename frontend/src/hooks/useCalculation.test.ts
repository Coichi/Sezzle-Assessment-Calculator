import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ApiError, type CalculationRequest, type CalculatorApi } from '../api/client'
import { useCalculation } from './useCalculation'

const request: CalculationRequest = { operation: 'add', a: 2, b: 3 }

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function setup() {
  const calls: ReturnType<typeof deferred<number>>[] = []
  const calculate = vi.fn<CalculatorApi['calculate']>(() => {
    const call = deferred<number>()
    calls.push(call)
    return call.promise
  })
  const hook = renderHook(() => useCalculation({ calculate }))
  const signalOf = (index: number) => calculate.mock.calls[index][1] as AbortSignal
  return { calculate, calls, signalOf, ...hook }
}

describe('useCalculation', () => {
  it('goes from idle to loading to success', async () => {
    const { result, calls, calculate } = setup()
    expect(result.current.state).toEqual({ status: 'idle' })

    act(() => void result.current.calculate(request))
    expect(result.current.state).toEqual({ status: 'loading', request })
    expect(calculate).toHaveBeenCalledWith(request, expect.any(AbortSignal))

    await act(async () => calls[0].resolve(5))
    expect(result.current.state).toEqual({ status: 'success', request, result: 5 })
  })

  it('turns failures into a user-facing message', async () => {
    const { result, calls } = setup()

    act(() => void result.current.calculate(request))
    await act(async () => calls[0].reject(new ApiError('division by zero is undefined', 'division_by_zero', 422)))

    expect(result.current.state).toEqual({ status: 'error', request, message: "Can't divide by zero." })
  })

  it('reset() aborts the request in flight and ignores its late result', async () => {
    const { result, calls, signalOf } = setup()

    act(() => void result.current.calculate(request))
    act(() => result.current.reset())
    expect(signalOf(0).aborted).toBe(true)
    expect(result.current.state).toEqual({ status: 'idle' })

    await act(async () => calls[0].resolve(5))
    expect(result.current.state).toEqual({ status: 'idle' })
  })

  it('ignores a late failure after reset()', async () => {
    const { result, calls } = setup()

    act(() => void result.current.calculate(request))
    act(() => result.current.reset())
    await act(async () => calls[0].reject(new Error('aborted')))

    expect(result.current.state).toEqual({ status: 'idle' })
  })

  it('lets a newer calculation supersede an older one', async () => {
    const { result, calls, signalOf } = setup()
    const newer: CalculationRequest = { operation: 'multiply', a: 4, b: 5 }

    act(() => void result.current.calculate(request))
    act(() => void result.current.calculate(newer))
    expect(signalOf(0).aborted).toBe(true)
    expect(signalOf(1).aborted).toBe(false)

    await act(async () => calls[0].resolve(5))
    expect(result.current.state).toEqual({ status: 'loading', request: newer })

    await act(async () => calls[1].resolve(20))
    expect(result.current.state).toEqual({ status: 'success', request: newer, result: 20 })
  })

  it('aborts the request in flight on unmount', () => {
    const { result, signalOf, unmount } = setup()

    act(() => void result.current.calculate(request))
    unmount()

    expect(signalOf(0).aborted).toBe(true)
  })
})
