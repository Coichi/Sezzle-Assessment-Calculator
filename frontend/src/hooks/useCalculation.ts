import { useCallback, useEffect, useRef, useState } from 'react'
import type { CalculationRequest, CalculatorApi } from '../api/client'
import { describeError } from '../lib/errorMessage'

export type CalculationState =
  | { status: 'idle' }
  | { status: 'loading'; request: CalculationRequest }
  | { status: 'success'; request: CalculationRequest; result: number }
  | { status: 'error'; request: CalculationRequest; message: string }

const IDLE: CalculationState = { status: 'idle' }

/**
 * Owns the lifecycle of one API calculation at a time. Starting a new
 * calculation, calling reset() or unmounting aborts the request in flight, so
 * a slow, stale response can never overwrite newer state.
 */
export function useCalculation(api: CalculatorApi) {
  const [state, setState] = useState<CalculationState>(IDLE)
  const inFlight = useRef<AbortController | null>(null)

  const cancel = useCallback(() => {
    inFlight.current?.abort()
    inFlight.current = null
  }, [])

  useEffect(() => cancel, [cancel])

  const calculate = useCallback(
    async (request: CalculationRequest) => {
      cancel()
      const controller = new AbortController()
      inFlight.current = controller
      setState({ status: 'loading', request })

      try {
        const result = await api.calculate(request, controller.signal)
        if (!controller.signal.aborted) setState({ status: 'success', request, result })
      } catch (error) {
        if (!controller.signal.aborted) setState({ status: 'error', request, message: describeError(error) })
      } finally {
        if (inFlight.current === controller) inFlight.current = null
      }
    },
    [api, cancel],
  )

  const reset = useCallback(() => {
    cancel()
    setState(IDLE)
  }, [cancel])

  return { state, calculate, reset }
}
