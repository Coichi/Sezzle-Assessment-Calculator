import type { Operation } from '../lib/operations'

export interface CalculationRequest {
  operation: Operation
  a: number
  /** Omitted for unary operations such as sqrt. */
  b?: number
}

export interface CalculatorApi {
  /** Resolves with the result, or rejects with an ApiError (or an AbortError if `signal` aborts). */
  calculate(request: CalculationRequest, signal?: AbortSignal): Promise<number>
}

/** Codes produced by the client itself, as opposed to codes sent by the server. */
export type ClientErrorCode = 'network_error' | 'timeout' | 'http_error' | 'invalid_response'

/**
 * Every failure the client reports. `code` is either the server's error code
 * (e.g. "division_by_zero") or a ClientErrorCode; `status` is 0 when no HTTP
 * response was received.
 */
export class ApiError extends Error {
  readonly code: string
  readonly status: number

  constructor(message: string, code: string, status = 0) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
  }
}

export interface ApiClientOptions {
  /** Prefix for API URLs. Empty means same origin (the default). */
  baseUrl?: string
  /** Abort requests that take longer than this. */
  timeoutMs?: number
  /** Injected for tests; defaults to the global fetch. */
  fetch?: typeof fetch
}

export const DEFAULT_TIMEOUT_MS = 10_000

export function createApiClient({
  baseUrl = '',
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetch: fetchImpl = (input, init) => globalThis.fetch(input, init),
}: ApiClientOptions = {}): CalculatorApi {
  const root = baseUrl.replace(/\/+$/, '')

  return {
    async calculate({ operation, a, b }, signal) {
      // One controller aborts the request on either a caller cancel or our timeout.
      const controller = new AbortController()
      const forwardAbort = () => controller.abort(signal?.reason)
      if (signal?.aborted) forwardAbort()
      signal?.addEventListener('abort', forwardAbort, { once: true })

      let timedOut = false
      const timer = setTimeout(() => {
        timedOut = true
        controller.abort()
      }, timeoutMs)

      try {
        const response = await fetchImpl(`${root}/api/v1/${operation}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(b === undefined ? { a } : { a, b }),
          signal: controller.signal,
        })
        const payload = parseJson(await response.text())

        if (!response.ok) throw httpError(response.status, payload)
        if (!isResultPayload(payload)) {
          throw new ApiError('The server sent a response the app does not understand.', 'invalid_response', response.status)
        }
        return payload.result
      } catch (error) {
        if (error instanceof ApiError) throw error
        if (signal?.aborted) throw error // cancelled by the caller: let them recognise their AbortError
        if (timedOut) throw new ApiError(`The request timed out after ${timeoutMs / 1000}s.`, 'timeout')
        throw new ApiError('The calculator service could not be reached.', 'network_error')
      } finally {
        clearTimeout(timer)
        signal?.removeEventListener('abort', forwardAbort)
      }
    },
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

function httpError(status: number, payload: unknown): ApiError {
  if (isErrorPayload(payload)) {
    return new ApiError(payload.error.message, payload.error.code, status)
  }
  return new ApiError(`The server responded with HTTP ${status}.`, 'http_error', status)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isResultPayload(payload: unknown): payload is { result: number } {
  return isRecord(payload) && typeof payload.result === 'number' && Number.isFinite(payload.result)
}

function isErrorPayload(payload: unknown): payload is { error: { code: string; message: string } } {
  return (
    isRecord(payload) &&
    isRecord(payload.error) &&
    typeof payload.error.code === 'string' &&
    typeof payload.error.message === 'string'
  )
}

/** The app's client: same-origin by default, overridable at build time. */
export const apiClient = createApiClient({ baseUrl: import.meta.env.VITE_API_BASE_URL ?? '' })
