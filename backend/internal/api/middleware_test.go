package api

import (
	"bytes"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
)

func TestCORS(t *testing.T) {
	const allowed = "http://localhost:4681"

	tests := []struct {
		name       string
		origins    []string
		method     string
		origin     string
		preflight  bool
		wantStatus int
		wantACAO   string
	}{
		{name: "disabled by default", origins: nil, method: "POST", origin: allowed, wantStatus: 200, wantACAO: ""},
		{name: "allowed origin", origins: []string{allowed}, method: "POST", origin: allowed, wantStatus: 200, wantACAO: allowed},
		{name: "other origin", origins: []string{allowed}, method: "POST", origin: "https://evil.example", wantStatus: 200, wantACAO: ""},
		{name: "same-origin request", origins: []string{allowed}, method: "POST", origin: "", wantStatus: 200, wantACAO: ""},
		{name: "wildcard", origins: []string{"*"}, method: "POST", origin: "https://any.example", wantStatus: 200, wantACAO: "https://any.example"},
		{name: "preflight allowed", origins: []string{allowed}, method: "OPTIONS", origin: allowed, preflight: true, wantStatus: 204, wantACAO: allowed},
		{name: "preflight other origin", origins: []string{allowed}, method: "OPTIONS", origin: "https://evil.example", preflight: true, wantStatus: 405, wantACAO: ""},
		{name: "plain OPTIONS is routed", origins: []string{allowed}, method: "OPTIONS", origin: allowed, wantStatus: 405, wantACAO: allowed},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			h := NewHandler(Config{AllowedOrigins: tt.origins})
			req := httptest.NewRequest(tt.method, "/api/v1/add", strings.NewReader(`{"a":1,"b":2}`))
			req.Header.Set("Content-Type", jsonType)
			if tt.origin != "" {
				req.Header.Set("Origin", tt.origin)
			}
			if tt.preflight {
				req.Header.Set("Access-Control-Request-Method", "POST")
				req.Header.Set("Access-Control-Request-Headers", "content-type")
			}
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, req)

			if rec.Code != tt.wantStatus {
				t.Fatalf("status = %d, want %d; body: %s", rec.Code, tt.wantStatus, rec.Body)
			}
			if got := rec.Header().Get("Access-Control-Allow-Origin"); got != tt.wantACAO {
				t.Errorf("Access-Control-Allow-Origin = %q, want %q", got, tt.wantACAO)
			}
			if len(tt.origins) > 0 && rec.Header().Get("Vary") != "Origin" {
				t.Errorf("Vary = %q, want Origin", rec.Header().Get("Vary"))
			}
			if tt.wantStatus == http.StatusNoContent {
				if got := rec.Header().Get("Access-Control-Allow-Methods"); !strings.Contains(got, "POST") {
					t.Errorf("Access-Control-Allow-Methods = %q, want it to include POST", got)
				}
				if got := rec.Header().Get("Access-Control-Allow-Headers"); got != "Content-Type" {
					t.Errorf("Access-Control-Allow-Headers = %q, want Content-Type", got)
				}
			}
		})
	}
}

func TestRequestLogging(t *testing.T) {
	var buf bytes.Buffer
	h := NewHandler(Config{Logger: slog.New(slog.NewTextHandler(&buf, nil))})

	serve(t, h, http.MethodGet, "/api/health", "", "")
	serve(t, h, http.MethodPost, "/api/v1/divide", jsonType, `{"a":1,"b":0}`)

	logs := buf.String()
	for _, want := range []string{
		"method=GET path=/api/health status=200",
		"method=POST path=/api/v1/divide status=422",
	} {
		if !strings.Contains(logs, want) {
			t.Errorf("logs missing %q:\n%s", want, logs)
		}
	}
}

func TestStatusRecorderUnwrap(t *testing.T) {
	inner := httptest.NewRecorder()
	rec := &statusRecorder{ResponseWriter: inner}
	if rec.Unwrap() != inner {
		t.Fatal("Unwrap did not return the wrapped ResponseWriter")
	}
}

func TestStaticFrontend(t *testing.T) {
	const indexHTML = `<!doctype html><title>Calculator</title>`
	h := NewHandler(Config{Static: fstest.MapFS{
		"index.html":           {Data: []byte(indexHTML)},
		"favicon.svg":          {Data: []byte(`<svg xmlns="http://www.w3.org/2000/svg"/>`)},
		"assets/index-abc1.js": {Data: []byte(`console.log("app")`)},
	}})

	tests := []struct {
		name        string
		method      string
		path        string
		wantStatus  int
		wantBody    string // substring
		wantCaching string
	}{
		{"root serves index", "GET", "/", 200, indexHTML, "no-cache"},
		{"deep link falls back to index", "GET", "/history/42", 200, indexHTML, "no-cache"},
		{"directory falls back to index", "GET", "/assets/", 200, indexHTML, "no-cache"},
		{"fingerprinted asset is immutable", "GET", "/assets/index-abc1.js", 200, `console.log("app")`, "public, max-age=31536000, immutable"},
		{"other files are served", "GET", "/favicon.svg", 200, "<svg", ""},
		{"HEAD is allowed", "HEAD", "/", 200, "", "no-cache"},
		{"POST is rejected", "POST", "/", 405, codeMethodNotAllowed, ""},
		{"API still works", "GET", "/api/health", 200, `"ok"`, ""},
		{"unknown API path is JSON 404, not index", "GET", "/api/nope", 404, codeNotFound, ""},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			rec := serve(t, h, tt.method, tt.path, "", "")
			if rec.Code != tt.wantStatus {
				t.Fatalf("status = %d, want %d", rec.Code, tt.wantStatus)
			}
			if !strings.Contains(rec.Body.String(), tt.wantBody) {
				t.Errorf("body = %q, want it to contain %q", rec.Body.String(), tt.wantBody)
			}
			if got := rec.Header().Get("Cache-Control"); got != tt.wantCaching {
				t.Errorf("Cache-Control = %q, want %q", got, tt.wantCaching)
			}
		})
	}
}
