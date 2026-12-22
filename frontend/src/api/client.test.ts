import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, apiClient, createApiClient, type CalculationRequest } from './client'

const add: CalculationRequest = { operation: 'add', a: 2, b: 3 }

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

/** A fetch that never answers, but rejects like the real one when aborted. */
const hangingFetch = () =>
  vi.fn<typeof fetch>(
    (_input, init) =>
      new Promise((_resolve, reject) => {
        const signal = init?.signal
        if (signal?.aborted) return reject(signal.reason)
        signal?.addEventListener('abort', () => reject(signal.reason))
      }),
  )

afterEach(() => {
  vi.useRealTimers()
})

describe('createApiClient', () => {
  it('POSTs the operands as JSON and resolves with the result', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(jsonResponse({ operation: 'add', result: 5 }))
    const client = createApiClient({ baseUrl: 'http://api.test/', fetch })

    await expect(client.calculate(add)).resolves.toBe(5)

    expect(fetch).toHaveBeenCalledOnce()
    const [url, init] = fetch.mock.calls[0]
    expect(url).toBe('http://api.test/api/v1/add')
    expect(init).toMatchObject({
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    })
    expect(JSON.parse(String(init?.body))).toEqual({ a: 2, b: 3 })
  })

  it('omits b for unary operations and defaults to the same origin', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(jsonResponse({ operation: 'sqrt', result: 4 }))
    const client = createApiClient({ fetch })

    await expect(client.calculate({ operation: 'sqrt', a: 16 })).resolves.toBe(4)

    const [url, init] = fetch.mock.calls[0]
    expect(url).toBe('/api/v1/sqrt')
    expect(JSON.parse(String(init?.body))).toEqual({ a: 16 })
  })

  it('turns API error responses into an ApiError carrying the server code', async () => {
    const body = { error: { code: 'division_by_zero', message: 'division by zero is undefined' } }
    const client = createApiClient({ fetch: vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(body, 422)) })

    const error = await client.calculate({ operation: 'divide', a: 1, b: 0 }).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({
      name: 'ApiError',
      code: 'division_by_zero',
      status: 422,
      message: 'division by zero is undefined',
    })
  })

  it.each([
    ['an HTML error page', new Response('<h1>Bad Gateway</h1>', { status: 502 })],
    ['JSON without an error object', jsonResponse({ message: 'nope' }, 500)],
    ['an error object with the wrong shape', jsonResponse({ error: { code: 42 } }, 400)],
  ])('reports %s as an http_error', async (_name, response) => {
    const client = createApiClient({ fetch: vi.fn<typeof fetch>().mockResolvedValue(response) })
    await expect(client.calculate(add)).rejects.toMatchObject({ code: 'http_error', status: response.status })
  })

  it.each([
    ['an empty object', jsonResponse({})],
    ['a string result', jsonResponse({ result: '5' })],
    ['a null result', jsonResponse({ result: null })],
    ['a non-object body', jsonResponse([5])],
    ['a body that is not JSON', new Response('5 apples', { status: 200 })],
  ])('rejects a success response with %s', async (_name, response) => {
    const client = createApiClient({ fetch: vi.fn<typeof fetch>().mockResolvedValue(response) })
    await expect(client.calculate(add)).rejects.toMatchObject({ code: 'invalid_response', status: 200 })
  })

  it('reports network failures', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockRejectedValue(new TypeError('Failed to fetch'))
    const client = createApiClient({ fetch })

    await expect(client.calculate(add)).rejects.toMatchObject({ name: 'ApiError', code: 'network_error', status: 0 })
  })

  it('aborts and reports requests that exceed the timeout', async () => {
    vi.useFakeTimers()
    const fetch = hangingFetch()
    const client = createApiClient({ fetch, timeoutMs: 5_000 })

    const outcome = expect(client.calculate(add)).rejects.toMatchObject({ code: 'timeout' })
    await vi.advanceTimersByTimeAsync(5_000)
    await outcome

    expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(true)
  })

  it('passes a caller abort through as an AbortError, not an ApiError', async () => {
    const client = createApiClient({ fetch: hangingFetch() })
    const controller = new AbortController()

    const pending = client.calculate(add, controller.signal).catch((e: unknown) => e)
    controller.abort()
    const error = await pending

    expect(error).not.toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ name: 'AbortError' })
  })

  it('honours a signal that is already aborted', async () => {
    const client = createApiClient({ fetch: hangingFetch() })
    const controller = new AbortController()
    controller.abort()

    await expect(client.calculate(add, controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('stops listening to the caller signal once the request settles', async () => {
    const controller = new AbortController()
    const removeListener = vi.spyOn(controller.signal, 'removeEventListener')
    const client = createApiClient({ fetch: vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ result: 1 })) })

    await client.calculate(add, controller.signal)

    expect(removeListener).toHaveBeenCalledWith('abort', expect.any(Function))
  })
})

describe('apiClient', () => {
  it('uses the global fetch against the same origin', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(jsonResponse({ result: 42 }))
    vi.stubGlobal('fetch', fetch)

    await expect(apiClient.calculate({ operation: 'multiply', a: 6, b: 7 })).resolves.toBe(42)
    expect(fetch).toHaveBeenCalledWith('/api/v1/multiply', expect.objectContaining({ method: 'POST' }))
  })
})
