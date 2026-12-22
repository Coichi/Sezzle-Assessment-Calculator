package api

import (
	"fmt"
	"net/http"

	"calculator/internal/calc"
)

// calculateRequest uses pointers so a missing field can be told apart from 0.
type calculateRequest struct {
	A *float64 `json:"a"`
	B *float64 `json:"b"`
}

type calculateResponse struct {
	Operation string  `json:"operation"`
	Result    float64 `json:"result"`
}

type healthResponse struct {
	Status string `json:"status"`
}

func (req calculateRequest) validate(op calc.Operation) *apiError {
	if req.A == nil {
		return invalidField(`field "a" is required`)
	}
	if op.Arity == 2 && req.B == nil {
		return invalidField(`field "b" is required`)
	}
	if op.Arity == 1 && req.B != nil {
		return invalidField(fmt.Sprintf(`field "b" is not accepted by %s`, op.Name))
	}
	return nil
}

// handleCalculate returns a handler bound to a single operation.
func handleCalculate(op calc.Operation) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req calculateRequest
		if err := decodeJSON(w, r, &req); err != nil {
			writeError(w, err)
			return
		}
		if err := req.validate(op); err != nil {
			writeError(w, err)
			return
		}

		var b float64
		if req.B != nil {
			b = *req.B
		}
		result, err := op.Apply(*req.A, b)
		if err != nil {
			writeError(w, domainError(err))
			return
		}
		writeJSON(w, http.StatusOK, calculateResponse{Operation: op.Name, Result: result})
	}
}

func handleHealth(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, healthResponse{Status: "ok"})
}

func handleNotFound(w http.ResponseWriter, r *http.Request) {
	writeError(w, &apiError{
		Status:  http.StatusNotFound,
		Code:    codeNotFound,
		Message: fmt.Sprintf("no route for %s", r.URL.Path),
	})
}
