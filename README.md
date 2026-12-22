# Calculator

A full-stack calculator: a **React + TypeScript** frontend backed by a **Go** JSON API.
Every calculation is performed by the API; the browser only collects input and renders results.

Operations: addition, subtraction, multiplication, division, exponentiation, square root and percentage.

```
┌──────────────────────┐   POST /api/v1/{op}   ┌────────────────────────────────┐
│ React + TS (Vite)    │ ────────────────────▶ │ Go: internal/api (HTTP, JSON)  │
│ UI → hook → client   │ ◀──────── JSON ────── │      └▶ internal/calc (math)   │
└──────────────────────┘                       └────────────────────────────────┘
In production a single Go binary serves both the API and the built UI.
```

| Default port | Serves |
|---|---|
| **4680** | The Go API, plus the built UI in Docker / production mode |
| **4681** | The Vite dev server (`npm run dev`), which proxies `/api` to 4680 |

## Contents

- [Quick start (Docker)](#quick-start-docker)
- [Running without Docker](#running-without-docker)
- [Configuration](#configuration)
- [Project structure](#project-structure)
- [Tests and coverage](#tests-and-coverage)
- [API reference](#api-reference)
- [Design decisions](#design-decisions)
- [Dependencies](#dependencies)

## Quick start (Docker)

```bash
docker build -t calculator .
docker run --rm -p 4680:4680 calculator
```

Open <http://localhost:4680>. The API is under the same origin, e.g. <http://localhost:4680/api/health>.

The image is multi-stage: Node builds the React app, Go compiles a static binary, and the
runtime stage is `distroless/static` running as a non-root user (about 17 MB). Configure it
with the [environment variables](#configuration) below, e.g. `docker run -e PORT=9000 -p 9000:9000 calculator`.

## Running without Docker

Prerequisites: **Go 1.24+** ([go.dev/dl](https://go.dev/dl), or `winget install GoLang.Go` on Windows)
and **Node.js 22.12+**. Open a new terminal after installing so `go` is on your `PATH`.

There are two ways to run the app; pick by what you are doing.

### Option 1: development mode (two terminals, live reload)

Terminal 1, the API on port 4680:

```bash
cd backend
go run ./cmd/server
```

Terminal 2, the frontend on port 4681:

```bash
cd frontend
npm install
npm run dev
```

Open <http://localhost:4681>. Vite serves the UI with hot reload and proxies `/api/*` to
`http://localhost:4680`, so the browser sees a single origin and no CORS setup is needed.
Frontend edits appear instantly; restart `go run` after backend edits.

### Option 2: production mode (one process, no Node at runtime)

Build the UI once, then let the Go server serve it next to the API, exactly like the Docker image:

```bash
# bash / zsh, from the repository root
(cd frontend && npm ci && npm run build)
cd backend
STATIC_DIR=../frontend/dist go run ./cmd/server
```

```powershell
# PowerShell, from the repository root
cd frontend; npm ci; npm run build; cd ..
cd backend
$env:STATIC_DIR = "../frontend/dist"; go run ./cmd/server
```

Open <http://localhost:4680>: UI and API on one port. (In PowerShell, `$env:STATIC_DIR` stays set for the
rest of that session; `Remove-Item Env:STATIC_DIR` clears it.) For a standalone executable instead of
`go run`, use `go build -o bin/ ./cmd/server` and run `bin/server` (`bin\server.exe` on Windows) with the
same `STATIC_DIR`.

### Only Node installed?

Only the API needs Go. Without it, you can still use Option 1 by running just the API from the official
Go image. Run this from `backend/`:

```bash
# bash / zsh / Git Bash
MSYS_NO_PATHCONV=1 docker run --rm -p 4680:4680 -v "$(pwd -W 2>/dev/null || pwd):/src" -w /src golang:1.27 go run ./cmd/server
```

```powershell
# PowerShell
docker run --rm -p 4680:4680 -v "${PWD}:/src" -w /src golang:1.27 go run ./cmd/server
```

> **Why the extra bits in bash?** Git Bash on Windows silently rewrites Unix-style paths such as `/src`
> into Windows paths (`C:/Program Files/Git/src`), which Docker rejects. `MSYS_NO_PATHCONV=1` turns that
> off and `pwd -W` hands Docker a Windows path. On macOS and Linux both are harmless no-ops.

## Configuration

| Variable | Where | Default | Purpose |
|---|---|---|---|
| `PORT` | backend | `4680` | Port to listen on. |
| `STATIC_DIR` | backend | _(unset)_ | Directory with the built frontend to serve at `/` (set in the Docker image). |
| `CORS_ALLOWED_ORIGINS` | backend | _(unset)_ | Comma-separated origins allowed to call the API cross-origin, or `*`. Unset = CORS off. |
| `API_PROXY_TARGET` | frontend dev | `http://localhost:4680` | Where `npm run dev` / `npm run preview` proxy `/api`. |
| `VITE_API_BASE_URL` | frontend build | _(empty = same origin)_ | API origin baked into the bundle for split deployments. |

The frontend port (4681) is set in [`frontend/vite.config.ts`](frontend/vite.config.ts) with `strictPort`, so Vite
fails loudly if the port is taken instead of silently picking another; override it once with
`npm run dev -- --port 5000`.

**Split-origin setup** (frontend and API on different origins, no proxy):

```bash
# bash / zsh
CORS_ALLOWED_ORIGINS=http://localhost:4681 go run ./cmd/server   # in backend/
VITE_API_BASE_URL=http://localhost:4680 npm run dev               # in frontend/
```

```powershell
# PowerShell
$env:CORS_ALLOWED_ORIGINS = "http://localhost:4681"; go run ./cmd/server   # in backend/
$env:VITE_API_BASE_URL = "http://localhost:4680"; npm run dev               # in frontend/
```

### Other useful scripts

```bash
# frontend
npm run build        # type-check + production build into dist/
npm run preview      # serve the production build on 4681 (proxying /api to 4680)
npm run lint         # oxlint
npm run typecheck    # tsc -b

# backend
go vet ./...
gofmt -l .
```

## Project structure

```
backend/
  cmd/server/          entry point: config from env, http.Server with timeouts, graceful shutdown
  internal/calc/       pure arithmetic + the operation table (no HTTP)
  internal/api/        routing, JSON decoding/validation, error mapping, CORS, logging, SPA serving
frontend/
  src/api/             typed API client (fetch, timeouts, error normalisation); no UI code
  src/lib/             operation metadata, input parsing/formatting, validation, error copy
  src/hooks/           useCalculation: request lifecycle (loading/success/error, cancellation)
  src/components/      Calculator, Display, NumberField, OperationPad
Dockerfile             multi-stage full-stack build
```

## Tests and coverage

### Backend

```bash
cd backend
go test -race ./...                                          # -race needs a C compiler (gcc); without one, use: go test ./...
go test -covermode=atomic -coverprofile=coverage.out ./...   # coverage profile
go tool cover -func=coverage.out                             # per-function summary
go tool cover -html=coverage.out -o coverage.html            # browsable report
go test -run='^$' -fuzz=FuzzCalculate -fuzztime=30s ./internal/api   # optional fuzzing
```

#### Without a local Go install

The official Go image runs the same commands (and includes gcc, so `-race` works). Run this from `backend/`:

```bash
# bash / zsh / Git Bash
MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W 2>/dev/null || pwd):/src" -w /src golang:1.27 sh -c \
  'go test -race -covermode=atomic -coverprofile=coverage.out ./... && go tool cover -func=coverage.out && go tool cover -html=coverage.out -o coverage.html'
```

```powershell
# PowerShell
docker run --rm -v "${PWD}:/src" -w /src golang:1.27 sh -c 'go test -race -covermode=atomic -coverprofile=coverage.out ./... && go tool cover -func=coverage.out && go tool cover -html=coverage.out -o coverage.html'
```

The reports are written to `backend/coverage.out` and `backend/coverage.html`. See
[Only Node installed?](#only-node-installed) for why the bash version needs `MSYS_NO_PATHCONV` and `pwd -W`.

### Frontend

```bash
cd frontend
npm test                 # run once
npm run test:watch       # watch mode
npm run test:coverage    # text summary + coverage/index.html (also lcov and json-summary)
```

Coverage thresholds (90% statements/branches/functions/lines) are enforced, so `test:coverage`
fails if coverage regresses.

### Current results

| Suite | Tests | Coverage |
|---|---|---|
| Go `internal/calc` | table-driven + examples | **100%** statements |
| Go `internal/api` | handlers, validation, CORS, static files, logging, fuzz seeds | **100%** statements |
| Go `cmd/server` | config parsing, start → serve → graceful shutdown, port-in-use | 85% (untested: `main()` itself and two shutdown-failure branches) |
| **Go total** | 25 tests / 235 incl. subtests, all passing with `-race` | **96.9%** statements |
| **Frontend** | 134 tests in 8 files, all passing | **99.5%** statements, **99.2%** branches, **100%** functions and lines |

What is covered:

- **calc**: every operation, overflow to ±Inf, NaN (e.g. `(-8)^(1/3)`), division by ±0, negative square roots, `-0` normalisation, percentage precision.
- **api**: success for every route; 400/413/415/422/404/405 paths including malformed, truncated, empty, oversized and trailing JSON, `null`, wrong types, unknown fields, out-of-range numbers (`1e400`), wrong content type and wrong method; a fuzz target asserting that no input yields a 5xx or non-JSON reply.
- **frontend**: input parsing/formatting, validation, the API client against a mocked `fetch` (success, server errors, non-JSON errors, malformed success bodies, network failure, timeout, caller abort), the request-lifecycle hook (stale responses, supersession, unmount), component behaviour (every operation, keyboard submit, validation and focus, loading, error display and recovery, ±, AC, “Use result”) and an App-level integration test from click to `fetch`.

## API reference

All endpoints accept and return JSON. Requests must send `Content-Type: application/json`.

| Method | Path | Body | Result |
|---|---|---|---|
| `GET` | `/api/health` | — | `{"status":"ok"}` |
| `POST` | `/api/v1/add` | `{"a": n, "b": n}` | a + b |
| `POST` | `/api/v1/subtract` | `{"a": n, "b": n}` | a − b |
| `POST` | `/api/v1/multiply` | `{"a": n, "b": n}` | a × b |
| `POST` | `/api/v1/divide` | `{"a": n, "b": n}` | a ÷ b |
| `POST` | `/api/v1/power` | `{"a": n, "b": n}` | a raised to b |
| `POST` | `/api/v1/sqrt` | `{"a": n}` | √a (`b` is rejected) |
| `POST` | `/api/v1/percentage` | `{"a": n, "b": n}` | a % of b (`15`, `200` → `30`) |

Success responses: `200 {"operation": "<name>", "result": <number>}`.
Error responses: `{"error": {"code": "<stable code>", "message": "<human-readable>"}}`.

| Status | `code` | When |
|---|---|---|
| 400 | `invalid_json` | Empty body, malformed or truncated JSON, a non-object body, or more than one JSON value |
| 400 | `validation_error` | Missing/`null` field, non-numeric field, number out of float64 range, unknown field, `b` sent to `sqrt` |
| 404 | `not_found` | Unknown path under `/api` (e.g. an unsupported operation) |
| 405 | `method_not_allowed` | Wrong HTTP method (an `Allow` header lists the right one) |
| 413 | `payload_too_large` | Body over 4 KiB |
| 415 | `unsupported_media_type` | `Content-Type` is not `application/json` |
| 422 | `division_by_zero` | Divisor is 0 |
| 422 | `negative_sqrt` | Square root of a negative number |
| 422 | `non_finite_result` | The result would be NaN or ±Infinity (overflow, `0^-1`, `(-8)^0.5`) |
| 500 | `internal_error` | Unexpected server error (details are logged, never returned) |

### Examples

> On Windows PowerShell use `curl.exe` (plain `curl` is an alias for `Invoke-WebRequest`) and
> wrap JSON bodies in single quotes.

```console
$ curl -s localhost:4680/api/health
{"status":"ok"}

$ curl -s -X POST localhost:4680/api/v1/add -H 'Content-Type: application/json' -d '{"a": 2, "b": 3}'
{"operation":"add","result":5}

$ curl -s -X POST localhost:4680/api/v1/divide -H 'Content-Type: application/json' -d '{"a": 10, "b": 4}'
{"operation":"divide","result":2.5}

$ curl -s -X POST localhost:4680/api/v1/power -H 'Content-Type: application/json' -d '{"a": 2, "b": 10}'
{"operation":"power","result":1024}

$ curl -s -X POST localhost:4680/api/v1/sqrt -H 'Content-Type: application/json' -d '{"a": 16}'
{"operation":"sqrt","result":4}

$ curl -s -X POST localhost:4680/api/v1/percentage -H 'Content-Type: application/json' -d '{"a": 15, "b": 200}'
{"operation":"percentage","result":30}
```

Errors (`-i` shows the status line):

```console
$ curl -si -X POST localhost:4680/api/v1/divide -H 'Content-Type: application/json' -d '{"a": 1, "b": 0}'
HTTP/1.1 422 Unprocessable Entity
{"error":{"code":"division_by_zero","message":"division by zero is undefined"}}

$ curl -si -X POST localhost:4680/api/v1/sqrt -H 'Content-Type: application/json' -d '{"a": -9}'
HTTP/1.1 422 Unprocessable Entity
{"error":{"code":"negative_sqrt","message":"square root of a negative number is not a real number"}}

$ curl -si -X POST localhost:4680/api/v1/multiply -H 'Content-Type: application/json' -d '{"a": 1e308, "b": 10}'
HTTP/1.1 422 Unprocessable Entity
{"error":{"code":"non_finite_result","message":"result is not a finite number"}}

$ curl -si -X POST localhost:4680/api/v1/add -H 'Content-Type: application/json' -d '{"a": 2}'
HTTP/1.1 400 Bad Request
{"error":{"code":"validation_error","message":"field \"b\" is required"}}

$ curl -si -X POST localhost:4680/api/v1/add -H 'Content-Type: application/json' -d '{"a": "two", "b": 3}'
HTTP/1.1 400 Bad Request
{"error":{"code":"validation_error","message":"field \"a\" must be a number"}}

$ curl -si -X POST localhost:4680/api/v1/add -H 'Content-Type: application/json' -d '{"a": 1, "b": 2'
HTTP/1.1 400 Bad Request
{"error":{"code":"invalid_json","message":"malformed JSON: unexpected end of input"}}

$ curl -si -X POST localhost:4680/api/v1/add -d '{"a": 1, "b": 2}'
HTTP/1.1 415 Unsupported Media Type
{"error":{"code":"unsupported_media_type","message":"Content-Type must be application/json"}}

$ curl -si localhost:4680/api/v1/add
HTTP/1.1 405 Method Not Allowed
Allow: POST
{"error":{"code":"method_not_allowed","message":"method GET is not allowed; use POST"}}

$ curl -si -X POST localhost:4680/api/v1/modulo -H 'Content-Type: application/json' -d '{"a": 1, "b": 2}'
HTTP/1.1 404 Not Found
{"error":{"code":"not_found","message":"no route for /api/v1/modulo"}}
```

(Headers other than the status line and `Allow` are omitted above for brevity.)

## Design decisions

**Math is isolated from HTTP.** `internal/calc` is plain functions returning `(float64, error)` with
sentinel errors (`ErrDivisionByZero`, `ErrNegativeSqrt`, `ErrNonFinite`). It guarantees callers never
see NaN, ±Inf or `-0`, so it can be tested exhaustively without a server. `internal/api` translates
those errors to HTTP with `errors.Is`. A single operation table (name, arity, function) drives both
routing and tests, so adding an operation is one function plus one table row.

**One route per operation.** `POST /api/v1/add` and friends instead of a single `/calculate` with an
`operation` field. Each route has a fixed arity, which makes validation precise (`sqrt` rejects `b`),
URLs self-documenting, and logs/metrics naturally per-operation. The `/v1` prefix leaves room to evolve.

**Status codes say whose fault it is.** 400 means the request itself is wrong (shape, types, fields);
422 means it is well-formed but mathematically undefined; 413/415 cover transport problems. Error codes
are a stable contract the UI branches on, separate from the human-readable message. Go's `ServeMux`
answers method mismatches in plain text, so a tiny `allowMethods` middleware returns JSON 405s with an
`Allow` header instead.

**Strict decoding.** Operands are `*float64` so a missing field is distinguishable from `0`. The decoder
rejects unknown fields, trailing data and bodies over 4 KiB, and maps `encoding/json`'s errors (syntax,
type, overflow such as `1e400`) to specific messages.

**Floating point is honest at the API, friendly in the UI.** The API returns IEEE-754 results unchanged
(`0.1 + 0.2` → `0.30000000000000004`); the UI rounds to 15 significant digits for display (`0.3`), adds
digit grouping, and switches to scientific notation for very large/small values. Percentage multiplies
before dividing so `10% of 0.1` is exactly `0.01`, falling back to divide-first only on intermediate overflow.

**The client validates input, the server owns the math.** The UI checks that inputs are numbers (and finite)
before sending anything, but deliberately does not pre-check division by zero or negative roots: the API is
the single source of truth for mathematical rules, and its error codes are mapped to friendly messages.

**The API client is isolated and injectable.** `src/api/client.ts` knows nothing about React; it adds a
timeout, normalises every failure (network, timeout, HTTP error, malformed body) into an `ApiError`, and
distinguishes caller cancellation. Components receive the client as a prop, so tests substitute a fake
without module mocking; one App-level test exercises the real client against a mocked `fetch`.

**The UI can't get stuck.** `useCalculation` allows one request at a time: editing an input, switching
operation, pressing AC or unmounting aborts the request in flight, so a slow stale response can never
overwrite newer state. Every failure ends in a visible, announced message with the inputs preserved.

**Mobile-friendly inputs.** Inputs are `type="text"` with `inputMode="decimal"` rather than `type="number"`
(which silently empties invalid input and has no minus key on some mobile keyboards); a ± button covers
negatives. Font size ≥ 16 px avoids iOS zoom-on-focus, keys are ≥ 48 px tall, and the layout adapts down
to 320 px wide. Light/dark themes follow the OS, and motion respects `prefers-reduced-motion`.

**Same origin by default.** In production Go serves the SPA (with immutable caching for fingerprinted
assets and an `index.html` fallback), so there is no CORS to configure. In development Vite proxies `/api`.
CORS exists only as an opt-in for split deployments.

**Operational basics without frameworks.** `http.Server` read/write/idle timeouts, graceful shutdown on
SIGINT/SIGTERM, structured request logs via `log/slog`, and a `/api/health` endpoint for probes.

## Dependencies

**Backend:** none beyond the Go standard library (`net/http`'s pattern-matching `ServeMux`, `encoding/json`,
`log/slog`). The test suite also uses only the standard library (`httptest`, `testing/fstest`, fuzzing).

**Frontend runtime:** `react`, `react-dom`. No state library, router, UI kit or HTTP library; `fetch`
and component state are enough for one screen.

**Frontend tooling (dev only):**

| Package | Why |
|---|---|
| `vite`, `@vitejs/plugin-react` | Dev server with `/api` proxy and production bundler; the standard React + TS setup. |
| `typescript` | Strict type checking (`tsc -b` runs before every build). |
| `oxlint` | Fast linter from the Vite template, including React hooks rules. |
| `vitest`, `@vitest/coverage-v8` | Test runner sharing Vite's config and transforms; V8-native coverage. |
| `jsdom` | DOM environment for component tests. |
| `@testing-library/react`, `/dom`, `/user-event`, `/jest-dom` | Test components through accessible roles and realistic user interactions. |
| `@types/*` | Type definitions. |
