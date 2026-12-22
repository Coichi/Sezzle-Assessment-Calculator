import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import App from './App'

// These tests wire the real API client to a mocked fetch, covering the path
// from UI event to HTTP request to rendered response.

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function setup(fetchImpl: typeof fetch) {
  const fetchMock = vi.fn<typeof fetch>(fetchImpl)
  vi.stubGlobal('fetch', fetchMock)
  const user = userEvent.setup()
  render(<App />)
  return { fetchMock, user }
}

describe('App', () => {
  it('renders the calculator', () => {
    setup(() => Promise.resolve(jsonResponse({ result: 0 })))
    expect(screen.getByRole('heading', { level: 1, name: /calculator/i })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Calculator' })).toBeInTheDocument()
  })

  it('calculates through the API client', async () => {
    const { fetchMock, user } = setup(() => Promise.resolve(jsonResponse({ operation: 'multiply', result: 42 })))

    await user.click(screen.getByRole('button', { name: 'Multiply' }))
    await user.type(screen.getByLabelText('First number'), '6')
    await user.type(screen.getByLabelText('Second number'), '7')
    await user.click(screen.getByRole('button', { name: 'Calculate' }))

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Result: 42'))
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/multiply',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ a: 6, b: 7 }) }),
    )
  })

  it('shows the error returned by the API', async () => {
    const body = { error: { code: 'negative_sqrt', message: 'square root of a negative number is not a real number' } }
    const { user } = setup(() => Promise.resolve(jsonResponse(body, 422)))

    await user.click(screen.getByRole('button', { name: 'Square root' }))
    await user.type(screen.getByLabelText('Number'), '-9')
    await user.click(screen.getByRole('button', { name: 'Calculate' }))

    expect(await screen.findByRole('alert')).toHaveTextContent("Can't take the square root of a negative number.")
  })

  it('recovers after a network failure', async () => {
    const { fetchMock, user } = setup(() => Promise.reject(new TypeError('Failed to fetch')))

    await user.type(screen.getByLabelText('First number'), '2')
    await user.type(screen.getByLabelText('Second number'), '3')
    await user.click(screen.getByRole('button', { name: 'Calculate' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/Can't reach the calculator service/)

    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ operation: 'add', result: 5 })))
    await user.click(screen.getByRole('button', { name: 'Calculate' }))

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Result: 5'))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
