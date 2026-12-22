package api

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"strings"
)

// maxBodyBytes caps request bodies. A valid request is a few dozen bytes.
const maxBodyBytes = 4 << 10

// decodeJSON strictly decodes a single JSON object from the request body into
// dst. It requires a JSON content type, rejects unknown fields and trailing
// data, and turns every failure into a client-friendly *apiError.
func decodeJSON(w http.ResponseWriter, r *http.Request, dst any) *apiError {
	mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || mediaType != "application/json" {
		return &apiError{
			Status:  http.StatusUnsupportedMediaType,
			Code:    codeUnsupportedMediaType,
			Message: "Content-Type must be application/json",
		}
	}

	r.Body = http.MaxBytesReader(w, r.Body, maxBodyBytes)
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()

	if err := dec.Decode(dst); err != nil {
		return decodeError(err)
	}
	// Anything after the first value (another object, stray characters) is an error.
	if err := dec.Decode(&struct{}{}); !errors.Is(err, io.EOF) {
		if tooLarge := asTooLarge(err); tooLarge != nil {
			return tooLarge
		}
		return badJSON("request body must contain a single JSON object")
	}
	return nil
}

func decodeError(err error) *apiError {
	var (
		syntaxErr *json.SyntaxError
		typeErr   *json.UnmarshalTypeError
	)
	switch {
	case errors.Is(err, io.EOF):
		return badJSON("request body must not be empty")
	case errors.Is(err, io.ErrUnexpectedEOF):
		return badJSON("malformed JSON: unexpected end of input")
	case errors.As(err, &syntaxErr):
		return badJSON(fmt.Sprintf("malformed JSON at byte %d", syntaxErr.Offset))
	case errors.As(err, &typeErr):
		switch {
		case typeErr.Field == "":
			return badJSON("request body must be a JSON object")
		case strings.HasPrefix(typeErr.Value, "number"):
			// The value was a number, but it does not fit in a float64 (e.g. 1e400).
			return invalidField(fmt.Sprintf("field %q is out of range", typeErr.Field))
		default:
			return invalidField(fmt.Sprintf("field %q must be a number", typeErr.Field))
		}
	case strings.HasPrefix(err.Error(), "json: unknown field "):
		// encoding/json has no typed error for this case; the message is stable.
		field := strings.TrimPrefix(err.Error(), "json: unknown field ")
		return invalidField("unknown field " + field)
	}
	if tooLarge := asTooLarge(err); tooLarge != nil {
		return tooLarge
	}
	return badJSON("request body could not be decoded")
}

func asTooLarge(err error) *apiError {
	var maxErr *http.MaxBytesError
	if !errors.As(err, &maxErr) {
		return nil
	}
	return &apiError{
		Status:  http.StatusRequestEntityTooLarge,
		Code:    codePayloadTooLarge,
		Message: fmt.Sprintf("request body must not exceed %d bytes", maxErr.Limit),
	}
}
