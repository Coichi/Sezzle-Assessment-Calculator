package api

import (
	"encoding/json"
	"errors"
	"net/http"

	"calculator/internal/calc"
)

// Error codes returned in the "code" field of error responses. They are part
// of the API contract: clients may branch on them, so treat them as stable.
const (
	codeInvalidJSON          = "invalid_json"
	codeValidation           = "validation_error"
	codeUnsupportedMediaType = "unsupported_media_type"
	codePayloadTooLarge      = "payload_too_large"
	codeDivisionByZero       = "division_by_zero"
	codeNegativeSqrt         = "negative_sqrt"
	codeNonFiniteResult      = "non_finite_result"
	codeNotFound             = "not_found"
	codeMethodNotAllowed     = "method_not_allowed"
	codeInternal             = "internal_error"
)

// apiError describes an error response: HTTP status, stable code and a
// human-readable message.
type apiError struct {
	Status  int
	Code    string
	Message string
}

type errorResponse struct {
	Error errorDetail `json:"error"`
}

type errorDetail struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

func badJSON(msg string) *apiError {
	return &apiError{Status: http.StatusBadRequest, Code: codeInvalidJSON, Message: msg}
}

func invalidField(msg string) *apiError {
	return &apiError{Status: http.StatusBadRequest, Code: codeValidation, Message: msg}
}

// domainError maps a calc error to its HTTP representation. Mathematically
// undefined results are 422: the request was well-formed, but it cannot be
// computed.
func domainError(err error) *apiError {
	var code string
	switch {
	case errors.Is(err, calc.ErrDivisionByZero):
		code = codeDivisionByZero
	case errors.Is(err, calc.ErrNegativeSqrt):
		code = codeNegativeSqrt
	case errors.Is(err, calc.ErrNonFinite):
		code = codeNonFiniteResult
	default:
		return &apiError{Status: http.StatusInternalServerError, Code: codeInternal, Message: "internal server error"}
	}
	return &apiError{Status: http.StatusUnprocessableEntity, Code: code, Message: err.Error()}
}

// writeJSON encodes v before writing any headers, so an encoding failure can
// still be reported as a clean 500 instead of a truncated 200.
func writeJSON(w http.ResponseWriter, status int, v any) {
	body, err := json.Marshal(v)
	if err != nil {
		status = http.StatusInternalServerError
		body = []byte(`{"error":{"code":"` + codeInternal + `","message":"internal server error"}}`)
	}
	h := w.Header()
	h.Set("Content-Type", "application/json; charset=utf-8")
	h.Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(status)
	_, _ = w.Write(append(body, '\n')) // a write error means the client went away; nothing to do
}

func writeError(w http.ResponseWriter, e *apiError) {
	writeJSON(w, e.Status, errorResponse{Error: errorDetail{Code: e.Code, Message: e.Message}})
}
