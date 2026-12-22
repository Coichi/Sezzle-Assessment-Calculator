// Package calc implements the calculator's arithmetic.
//
// It knows nothing about HTTP or JSON, so the math can be tested and reused in
// isolation. Every operation returns either a finite result or one of the
// sentinel errors below; callers never receive NaN, ±Inf or negative zero.
package calc

import (
	"errors"
	"math"
)

// Domain errors returned by the operations. Match them with errors.Is.
var (
	ErrDivisionByZero = errors.New("division by zero is undefined")
	ErrNegativeSqrt   = errors.New("square root of a negative number is not a real number")
	ErrNonFinite      = errors.New("result is not a finite number")
)

// Add returns a + b.
func Add(a, b float64) (float64, error) { return finite(a + b) }

// Subtract returns a - b.
func Subtract(a, b float64) (float64, error) { return finite(a - b) }

// Multiply returns a × b.
func Multiply(a, b float64) (float64, error) { return finite(a * b) }

// Divide returns a ÷ b, or ErrDivisionByZero when b is zero.
func Divide(a, b float64) (float64, error) {
	if b == 0 {
		return 0, ErrDivisionByZero
	}
	return finite(a / b)
}

// Power returns base raised to exponent. Results that are not real numbers
// (e.g. (-8)^0.5) or that overflow (e.g. 10^400) yield ErrNonFinite.
func Power(base, exponent float64) (float64, error) {
	return finite(math.Pow(base, exponent))
}

// Sqrt returns the square root of x, or ErrNegativeSqrt when x is negative.
func Sqrt(x float64) (float64, error) {
	if x < 0 {
		return 0, ErrNegativeSqrt
	}
	return finite(math.Sqrt(x))
}

// Percentage returns percent% of value; for example Percentage(15, 200) is 30.
func Percentage(percent, value float64) (float64, error) {
	// Multiplying first keeps exact results exact (10% of 0.1 is 0.01, not
	// 0.010000000000000002). If that intermediate product overflows, dividing
	// first may still produce a representable answer.
	if product := percent * value; !math.IsInf(product, 0) {
		return finite(product / 100)
	}
	return finite(percent / 100 * value)
}

// finite rejects NaN and ±Inf and normalises negative zero to zero, so that
// clients never see "-0" in a response.
func finite(x float64) (float64, error) {
	if math.IsNaN(x) || math.IsInf(x, 0) {
		return 0, ErrNonFinite
	}
	if x == 0 {
		return 0, nil
	}
	return x, nil
}
