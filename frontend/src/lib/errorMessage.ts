import { ApiError } from '../api/client'

// User-facing copy for the error codes the UI expects. Anything else falls
// back to the server's own (already human-readable) message.
const MESSAGES: Readonly<Record<string, string>> = {
  division_by_zero: "Can't divide by zero.",
  negative_sqrt: "Can't take the square root of a negative number.",
  non_finite_result: 'The result is too large or undefined.',
  network_error: "Can't reach the calculator service. Check your connection and try again.",
  timeout: 'The calculator service took too long to respond. Please try again.',
}

const SERVER_PROBLEM = 'The calculator service ran into a problem. Please try again in a moment.'
const UNKNOWN_PROBLEM = 'Something went wrong. Please try again.'

/** Turns anything thrown by the API client into a message fit for the UI. */
export function describeError(error: unknown): string {
  if (!(error instanceof ApiError)) return UNKNOWN_PROBLEM
  if (Object.hasOwn(MESSAGES, error.code)) return MESSAGES[error.code]
  if (error.status >= 500 || error.code === 'invalid_response') return SERVER_PROBLEM
  return sentence(error.message)
}

function sentence(text: string): string {
  const trimmed = text.trim()
  if (trimmed === '') return UNKNOWN_PROBLEM
  const capitalised = trimmed[0].toUpperCase() + trimmed.slice(1)
  return /[.!?]$/.test(capitalised) ? capitalised : `${capitalised}.`
}
