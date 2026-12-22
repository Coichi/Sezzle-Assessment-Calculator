import { describe, expect, it } from 'vitest'
import { ApiError } from '../api/client'
import { describeError } from './errorMessage'

describe('describeError', () => {
  it.each<[string, unknown, string]>([
    ['division by zero', new ApiError('division by zero is undefined', 'division_by_zero', 422), "Can't divide by zero."],
    ['negative square root', new ApiError('…', 'negative_sqrt', 422), "Can't take the square root of a negative number."],
    ['non-finite result', new ApiError('…', 'non_finite_result', 422), 'The result is too large or undefined.'],
    ['network failure', new ApiError('…', 'network_error'), "Can't reach the calculator service. Check your connection and try again."],
    ['timeout', new ApiError('…', 'timeout'), 'The calculator service took too long to respond. Please try again.'],
  ])('uses friendly copy for %s', (_name, error, expected) => {
    expect(describeError(error)).toBe(expected)
  })

  it.each([
    new ApiError('internal server error', 'internal_error', 500),
    new ApiError('The server responded with HTTP 502.', 'http_error', 502),
    new ApiError('unexpected body', 'invalid_response', 200),
  ])('hides server-side details ($code)', (error) => {
    expect(describeError(error)).toBe('The calculator service ran into a problem. Please try again in a moment.')
  })

  it('falls back to the server message, formatted as a sentence', () => {
    expect(describeError(new ApiError('field "b" is required', 'validation_error', 400))).toBe('Field "b" is required.')
    expect(describeError(new ApiError('Already a sentence!', 'validation_error', 400))).toBe('Already a sentence!')
  })

  it.each([new ApiError('   ', 'validation_error', 400), new Error('boom'), 'a thrown string', undefined])(
    'uses a generic message for anything else (%#)',
    (error) => {
      expect(describeError(error)).toBe('Something went wrong. Please try again.')
    },
  )
})
