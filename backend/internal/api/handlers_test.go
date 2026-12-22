package api

import (
	"encoding/json"
	"errors"
	"math"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/iotest"

	"calculator/internal/calc"
)

const jsonType = "application/json"

// envelope covers both the success and the error response shapes.
type envelope struct {
	Operation string       `json:"operation"`
	Result    *float64     `json:"result"`
	Status    string       `json:"status"`
	Error     *errorDetail `json:"error"`
}

func serve(t *testing.T, h http.Handler, method, target, contentType, body string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(method, target, strings.NewReader(body))
	if contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func decodeEnvelope(t *testing.T, rec *httptest.ResponseRecorder) envelope {
	t.Helper()
	if ct := rec.Header().Get("Content-Type"); ct != "application/json; charset=utf-8" {
		t.Fatalf("Content-Type = %q, want application/json; charset=utf-8", ct)
	}
	var env envelope
	if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil {
		t.Fatalf("response is not valid JSON: %v\nbody: %s", err, rec.Body.String())
	}
	return env
}

func TestHealth(t *testing.T) {
	h := NewHandler(Config{})

	rec := serve(t, h, http.MethodGet, "/api/health", "", "")
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", rec.Code)
	}
	if env := decodeEnvelope(t, rec); env.Status != "ok" {
		t.Fatalf(`status field = %q, want "ok"`, env.Status)
	}

	if rec := serve(t, h, http.MethodHead, "/api/health", "", ""); rec.Code != http.StatusOK {
		t.Fatalf("HEAD status = %d, want 200", rec.Code)
	}
}

func TestCalculateSuccess(t *testing.T) {
	tests := []struct {
		path string
		body string
		want float64
	}{
		{"/api/v1/add", `{"a": 2, "b": 3}`, 5},
		{"/api/v1/add", `{"a": 0.1, "b": 0.2}`, 0.30000000000000004}, // raw IEEE-754 result; rounding is a display concern
		{"/api/v1/subtract", `{"a": 10, "b": 15.5}`, -5.5},
		{"/api/v1/multiply", `{"a": -4, "b": 2.5}`, -10},
		{"/api/v1/multiply", `{"a": -4, "b": 0}`, 0},
		{"/api/v1/divide", `{"a": 8, "b": 2}`, 4},
		{"/api/v1/divide", `{"a": 0, "b": -3}`, 0},
		{"/api/v1/power", `{"a": 2, "b": 10}`, 1024},
		{"/api/v1/power", `{"a": 4, "b": -0.5}`, 0.5},
		{"/api/v1/sqrt", `{"a": 16}`, 4},
		{"/api/v1/sqrt", `{"a": 0}`, 0},
		{"/api/v1/percentage", `{"a": 15, "b": 200}`, 30},
		{"/api/v1/add", `{"a": 1e308, "b": -1e308}`, 0},
		{"/api/v1/add", `{"b": 1, "a": 2}`, 3}, // field order does not matter
	}

	h := NewHandler(Config{})
	for _, tt := range tests {
		t.Run(tt.path+" "+tt.body, func(t *testing.T) {
			rec := serve(t, h, http.MethodPost, tt.path, jsonType, tt.body)
			if rec.Code != http.StatusOK {
				t.Fatalf("status = %d, want 200; body: %s", rec.Code, rec.Body)
			}
			env := decodeEnvelope(t, rec)
			if env.Error != nil {
				t.Fatalf("unexpected error: %+v", env.Error)
			}
			if env.Result == nil || *env.Result != tt.want {
				t.Fatalf("result = %v, want %v", env.Result, tt.want)
			}
			if wantOp := strings.TrimPrefix(tt.path, "/api/v1/"); env.Operation != wantOp {
				t.Fatalf("operation = %q, want %q", env.Operation, wantOp)
			}
		})
	}
}

func TestCalculateResponseShape(t *testing.T) {
	rec := serve(t, NewHandler(Config{}), http.MethodPost, "/api/v1/divide", jsonType, `{"a":8,"b":2}`)
	if got, want := rec.Body.String(), "{\"operation\":\"divide\",\"result\":4}\n"; got != want {
		t.Fatalf("body = %q, want %q", got, want)
	}
	if got := rec.Header().Get("X-Content-Type-Options"); got != "nosniff" {
		t.Fatalf("X-Content-Type-Options = %q, want nosniff", got)
	}
}

func TestCalculateErrors(t *testing.T) {
	tooBigValue := `{"a": 1, "b": 2, "pad": "` + strings.Repeat("x", maxBodyBytes) + `"}`
	tooBigTrailer := `{"a": 1, "b": 2}` + strings.Repeat(" ", maxBodyBytes)

	tests := []struct {
		name        string
		method      string
		path        string
		contentType string
		body        string
		wantStatus  int
		wantCode    string
		wantMessage string // substring
	}{
		// Domain errors: well-formed requests whose result is undefined.
		{"division by zero", "POST", "/api/v1/divide", jsonType, `{"a": 1, "b": 0}`, 422, codeDivisionByZero, "division by zero"},
		{"zero divided by zero", "POST", "/api/v1/divide", jsonType, `{"a": 0, "b": 0}`, 422, codeDivisionByZero, "division by zero"},
		{"negative square root", "POST", "/api/v1/sqrt", jsonType, `{"a": -9}`, 422, codeNegativeSqrt, "negative"},
		{"overflow to Inf", "POST", "/api/v1/multiply", jsonType, `{"a": 1e308, "b": 10}`, 422, codeNonFiniteResult, "finite"},
		{"power overflow", "POST", "/api/v1/power", jsonType, `{"a": 10, "b": 400}`, 422, codeNonFiniteResult, "finite"},
		{"power NaN", "POST", "/api/v1/power", jsonType, `{"a": -8, "b": 0.5}`, 422, codeNonFiniteResult, "finite"},
		{"zero to negative power", "POST", "/api/v1/power", jsonType, `{"a": 0, "b": -1}`, 422, codeNonFiniteResult, "finite"},

		// Field validation.
		{"missing a", "POST", "/api/v1/add", jsonType, `{"b": 2}`, 400, codeValidation, `"a" is required`},
		{"missing b", "POST", "/api/v1/add", jsonType, `{"a": 2}`, 400, codeValidation, `"b" is required`},
		{"empty object", "POST", "/api/v1/multiply", jsonType, `{}`, 400, codeValidation, `"a" is required`},
		{"null a", "POST", "/api/v1/add", jsonType, `{"a": null, "b": 2}`, 400, codeValidation, `"a" is required`},
		{"null body", "POST", "/api/v1/add", jsonType, `null`, 400, codeValidation, `"a" is required`},
		{"b on unary op", "POST", "/api/v1/sqrt", jsonType, `{"a": 4, "b": 2}`, 400, codeValidation, `"b" is not accepted by sqrt`},
		{"string operand", "POST", "/api/v1/add", jsonType, `{"a": "5", "b": 2}`, 400, codeValidation, `"a" must be a number`},
		{"bool operand", "POST", "/api/v1/add", jsonType, `{"a": 5, "b": true}`, 400, codeValidation, `"b" must be a number`},
		{"array operand", "POST", "/api/v1/add", jsonType, `{"a": [1], "b": 2}`, 400, codeValidation, `"a" must be a number`},
		{"number out of float64 range", "POST", "/api/v1/add", jsonType, `{"a": 1e400, "b": 2}`, 400, codeValidation, `"a" is out of range`},
		{"unknown field", "POST", "/api/v1/add", jsonType, `{"a": 1, "b": 2, "c": 3}`, 400, codeValidation, `unknown field "c"`},

		// Malformed bodies.
		{"empty body", "POST", "/api/v1/add", jsonType, ``, 400, codeInvalidJSON, "must not be empty"},
		{"syntax error", "POST", "/api/v1/add", jsonType, `{"a": 1,, "b": 2}`, 400, codeInvalidJSON, "malformed JSON at byte"},
		{"truncated JSON", "POST", "/api/v1/add", jsonType, `{"a": 1, "b": 2`, 400, codeInvalidJSON, "unexpected end"},
		{"NaN literal", "POST", "/api/v1/add", jsonType, `{"a": NaN, "b": 2}`, 400, codeInvalidJSON, "malformed JSON"},
		{"array body", "POST", "/api/v1/add", jsonType, `[1, 2]`, 400, codeInvalidJSON, "must be a JSON object"},
		{"scalar body", "POST", "/api/v1/add", jsonType, `42`, 400, codeInvalidJSON, "must be a JSON object"},
		{"two objects", "POST", "/api/v1/add", jsonType, `{"a": 1, "b": 2}{"a": 3}`, 400, codeInvalidJSON, "single JSON object"},
		{"trailing garbage", "POST", "/api/v1/add", jsonType, `{"a": 1, "b": 2} x`, 400, codeInvalidJSON, "single JSON object"},
		{"body too large", "POST", "/api/v1/add", jsonType, tooBigValue, 413, codePayloadTooLarge, "must not exceed"},
		{"trailer too large", "POST", "/api/v1/add", jsonType, tooBigTrailer, 413, codePayloadTooLarge, "must not exceed"},

		// Content type.
		{"missing content type", "POST", "/api/v1/add", "", `{"a": 1, "b": 2}`, 415, codeUnsupportedMediaType, "application/json"},
		{"form content type", "POST", "/api/v1/add", "application/x-www-form-urlencoded", `a=1&b=2`, 415, codeUnsupportedMediaType, "application/json"},
		{"malformed content type", "POST", "/api/v1/add", "application/json; =", `{"a": 1, "b": 2}`, 415, codeUnsupportedMediaType, "application/json"},

		// Routing and methods.
		{"GET on operation", "GET", "/api/v1/add", "", "", 405, codeMethodNotAllowed, "use POST"},
		{"PUT on operation", "PUT", "/api/v1/sqrt", jsonType, `{"a": 4}`, 405, codeMethodNotAllowed, "method PUT is not allowed"},
		{"POST on health", "POST", "/api/health", jsonType, `{}`, 405, codeMethodNotAllowed, "use GET, HEAD"},
		{"unknown operation", "POST", "/api/v1/modulo", jsonType, `{"a": 1, "b": 2}`, 404, codeNotFound, "/api/v1/modulo"},
		{"unknown api path", "GET", "/api/v2/add", "", "", 404, codeNotFound, "no route"},
		{"trailing slash", "POST", "/api/v1/add/", jsonType, `{"a": 1, "b": 2}`, 404, codeNotFound, "no route"},
		{"root without static files", "GET", "/", "", "", 404, codeNotFound, "no route"},
	}

	h := NewHandler(Config{})
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			rec := serve(t, h, tt.method, tt.path, tt.contentType, tt.body)
			if rec.Code != tt.wantStatus {
				t.Fatalf("status = %d, want %d; body: %s", rec.Code, tt.wantStatus, rec.Body)
			}
			env := decodeEnvelope(t, rec)
			if env.Error == nil {
				t.Fatalf("expected an error body, got %s", rec.Body)
			}
			if env.Error.Code != tt.wantCode {
				t.Errorf("code = %q, want %q", env.Error.Code, tt.wantCode)
			}
			if !strings.Contains(env.Error.Message, tt.wantMessage) {
				t.Errorf("message = %q, want it to contain %q", env.Error.Message, tt.wantMessage)
			}
			if env.Result != nil {
				t.Errorf("error response must not include a result, got %v", *env.Result)
			}
		})
	}
}

func TestMethodNotAllowedSetsAllowHeader(t *testing.T) {
	h := NewHandler(Config{})
	tests := map[string]string{
		"/api/v1/add": "POST",
		"/api/health": "GET, HEAD",
	}
	for path, want := range tests {
		rec := serve(t, h, http.MethodDelete, path, "", "")
		if got := rec.Header().Get("Allow"); got != want {
			t.Errorf("%s: Allow = %q, want %q", path, got, want)
		}
	}
}

func TestContentTypeParameters(t *testing.T) {
	h := NewHandler(Config{})
	for _, ct := range []string{"application/json; charset=utf-8", "Application/JSON"} {
		if rec := serve(t, h, http.MethodPost, "/api/v1/add", ct, `{"a":1,"b":2}`); rec.Code != http.StatusOK {
			t.Errorf("Content-Type %q: status = %d, want 200", ct, rec.Code)
		}
	}
}

func TestEveryOperationIsRouted(t *testing.T) {
	h := NewHandler(Config{})
	for _, op := range calc.Operations() {
		body := `{"a": 4, "b": 2}`
		if op.Arity == 1 {
			body = `{"a": 4}`
		}
		rec := serve(t, h, http.MethodPost, "/api/v1/"+op.Name, jsonType, body)
		if rec.Code != http.StatusOK {
			t.Errorf("%s: status = %d, want 200; body: %s", op.Name, rec.Code, rec.Body)
		}
	}
}

func TestBodyReadFailure(t *testing.T) {
	// e.g. the client disconnects mid-upload.
	req := httptest.NewRequest(http.MethodPost, "/api/v1/add", iotest.ErrReader(errors.New("connection reset")))
	req.Header.Set("Content-Type", jsonType)
	rec := httptest.NewRecorder()
	NewHandler(Config{}).ServeHTTP(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400", rec.Code)
	}
	if env := decodeEnvelope(t, rec); env.Error == nil || env.Error.Message != "request body could not be decoded" {
		t.Fatalf("body = %s, want a generic decode error", rec.Body)
	}
}

func TestDomainErrorUnknownIsInternal(t *testing.T) {
	e := domainError(errUnexpected{})
	if e.Status != http.StatusInternalServerError || e.Code != codeInternal {
		t.Fatalf("got %d %q, want 500 %q", e.Status, e.Code, codeInternal)
	}
	if strings.Contains(e.Message, "unexpected") {
		t.Fatalf("internal error details must not leak to clients: %q", e.Message)
	}
}

type errUnexpected struct{}

func (errUnexpected) Error() string { return "unexpected failure" }

func TestWriteJSONEncodingFailure(t *testing.T) {
	rec := httptest.NewRecorder()
	writeJSON(rec, http.StatusOK, math.NaN()) // NaN cannot be encoded as JSON
	if rec.Code != http.StatusInternalServerError {
		t.Fatalf("status = %d, want 500", rec.Code)
	}
	if env := decodeEnvelope(t, rec); env.Error == nil || env.Error.Code != codeInternal {
		t.Fatalf("body = %s, want an internal_error", rec.Body)
	}
}

// FuzzCalculate checks that no request body, however mangled, can make the
// API panic, return a 5xx, or reply with anything but well-formed JSON.
func FuzzCalculate(f *testing.F) {
	for _, body := range []string{
		`{"a":1,"b":2}`, `{"a":-1}`, `{"a":1,"b":0}`, `{"a":1e308,"b":1e308}`,
		`{}`, `null`, `[]`, `""`, ``, `{"a":1e400}`, `{"a":"x"}`, `{"a":1}{}`,
	} {
		for i := range calc.Operations() {
			f.Add(uint8(i), body)
		}
	}

	ops := calc.Operations()
	h := NewHandler(Config{})
	f.Fuzz(func(t *testing.T, opIndex uint8, body string) {
		op := ops[int(opIndex)%len(ops)]
		rec := serve(t, h, http.MethodPost, "/api/v1/"+op.Name, jsonType, body)
		if rec.Code >= 500 {
			t.Fatalf("status = %d for body %q", rec.Code, body)
		}
		env := decodeEnvelope(t, rec)
		switch {
		case rec.Code == http.StatusOK:
			if env.Result == nil || math.IsNaN(*env.Result) || math.IsInf(*env.Result, 0) {
				t.Fatalf("200 without a finite result for body %q: %s", body, rec.Body)
			}
		case env.Error == nil || env.Error.Code == "" || env.Error.Message == "":
			t.Fatalf("status %d without a complete error body for %q: %s", rec.Code, body, rec.Body)
		}
	})
}
