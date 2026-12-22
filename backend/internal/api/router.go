// Package api exposes the calculator over HTTP as a small JSON API and,
// optionally, serves the built frontend from the same origin.
package api

import (
	"io/fs"
	"log/slog"
	"net/http"

	"calculator/internal/calc"
)

// Config controls the optional behaviour of the handler returned by NewHandler.
type Config struct {
	// Static, when non-nil, holds the built frontend, served at "/".
	Static fs.FS
	// AllowedOrigins lists the browser origins allowed to call the API
	// cross-origin. "*" allows any origin; empty disables CORS.
	AllowedOrigins []string
	// Logger receives one line per request. Nil disables request logging.
	Logger *slog.Logger
}

// NewHandler builds the application's root handler:
//
//	GET  /api/health       liveness check
//	POST /api/v1/{op}      one route per calc operation
//	     /api/...          JSON 404 for anything else under /api
//	GET  /...              the frontend (when Config.Static is set)
func NewHandler(cfg Config) http.Handler {
	mux := http.NewServeMux()

	mux.Handle("/api/health", allowMethods(http.HandlerFunc(handleHealth), http.MethodGet, http.MethodHead))
	for _, op := range calc.Operations() {
		mux.Handle("/api/v1/"+op.Name, allowMethods(handleCalculate(op), http.MethodPost))
	}
	mux.HandleFunc("/api/", handleNotFound)

	if cfg.Static != nil {
		mux.Handle("/", allowMethods(spaHandler(cfg.Static), http.MethodGet, http.MethodHead))
	} else {
		mux.HandleFunc("/", handleNotFound)
	}

	return logRequests(cors(mux, cfg.AllowedOrigins), cfg.Logger)
}
