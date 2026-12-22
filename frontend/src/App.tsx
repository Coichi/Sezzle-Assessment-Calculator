import { apiClient, type CalculatorApi } from './api/client'
import { Calculator } from './components/Calculator'

interface AppProps {
  /** Injectable for tests; the real app talks to the Go API. */
  api?: CalculatorApi
}

export default function App({ api = apiClient }: AppProps) {
  return (
    <main className="app">
      <h1 className="app__title">Victor's Sezzle Calculator</h1>
      <Calculator api={api} />
    </main>
  )
}
