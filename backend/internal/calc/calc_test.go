package calc

import (
	"errors"
	"fmt"
	"math"
	"testing"
)

func TestBinaryOperations(t *testing.T) {
	tests := []struct {
		name    string
		fn      func(a, b float64) (float64, error)
		a, b    float64
		want    float64
		wantErr error
	}{
		{name: "add integers", fn: Add, a: 2, b: 3, want: 5},
		{name: "add negatives", fn: Add, a: -2.5, b: -0.5, want: -3},
		{name: "add overflow", fn: Add, a: math.MaxFloat64, b: math.MaxFloat64, wantErr: ErrNonFinite},
		{name: "add negative zeros normalises -0", fn: Add, a: math.Copysign(0, -1), b: math.Copysign(0, -1), want: 0},

		{name: "subtract", fn: Subtract, a: 10, b: 4, want: 6},
		{name: "subtract to negative", fn: Subtract, a: 4, b: 10, want: -6},
		{name: "subtract overflow", fn: Subtract, a: -math.MaxFloat64, b: math.MaxFloat64, wantErr: ErrNonFinite},

		{name: "multiply", fn: Multiply, a: 6, b: 7, want: 42},
		{name: "multiply by zero", fn: Multiply, a: 123.456, b: 0, want: 0},
		{name: "multiply negative by zero normalises -0", fn: Multiply, a: -5, b: 0, want: 0},
		{name: "multiply overflow", fn: Multiply, a: 1e200, b: 1e200, wantErr: ErrNonFinite},

		{name: "divide", fn: Divide, a: 8, b: 2, want: 4},
		{name: "divide to fraction", fn: Divide, a: 1, b: 4, want: 0.25},
		{name: "divide zero by number", fn: Divide, a: 0, b: 5, want: 0},
		{name: "divide by zero", fn: Divide, a: 1, b: 0, wantErr: ErrDivisionByZero},
		{name: "divide zero by zero", fn: Divide, a: 0, b: 0, wantErr: ErrDivisionByZero},
		{name: "divide by negative zero", fn: Divide, a: 1, b: math.Copysign(0, -1), wantErr: ErrDivisionByZero},
		{name: "divide overflow", fn: Divide, a: math.MaxFloat64, b: 0.5, wantErr: ErrNonFinite},

		{name: "power", fn: Power, a: 2, b: 10, want: 1024},
		{name: "power zero exponent", fn: Power, a: 99, b: 0, want: 1},
		{name: "power negative exponent", fn: Power, a: 2, b: -2, want: 0.25},
		{name: "power fractional exponent", fn: Power, a: 9, b: 0.5, want: 3},
		{name: "power negative base integer exponent", fn: Power, a: -2, b: 3, want: -8},
		{name: "power negative base fractional exponent is NaN", fn: Power, a: -8, b: 1.0 / 3, wantErr: ErrNonFinite},
		{name: "power overflow", fn: Power, a: 10, b: 400, wantErr: ErrNonFinite},
		{name: "power zero to negative is Inf", fn: Power, a: 0, b: -1, wantErr: ErrNonFinite},

		{name: "percentage", fn: Percentage, a: 15, b: 200, want: 30},
		{name: "percentage stays exact", fn: Percentage, a: 10, b: 0.1, want: 0.01},
		{name: "percentage negative", fn: Percentage, a: -50, b: 80, want: -40},
		{name: "percentage over 100", fn: Percentage, a: 250, b: 4, want: 10},
		{name: "percentage avoids intermediate overflow", fn: Percentage, a: 50, b: math.MaxFloat64, want: math.MaxFloat64 / 2},
		{name: "percentage overflow", fn: Percentage, a: 1e300, b: 1e300, wantErr: ErrNonFinite},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := tt.fn(tt.a, tt.b)
			assertResult(t, got, err, tt.want, tt.wantErr)
		})
	}
}

func TestSqrt(t *testing.T) {
	tests := []struct {
		name    string
		x       float64
		want    float64
		wantErr error
	}{
		{name: "perfect square", x: 16, want: 4},
		{name: "irrational", x: 2, want: math.Sqrt2},
		{name: "zero", x: 0, want: 0},
		{name: "negative zero normalises", x: math.Copysign(0, -1), want: 0},
		{name: "fraction", x: 0.25, want: 0.5},
		{name: "negative", x: -1, wantErr: ErrNegativeSqrt},
		{name: "positive infinity", x: math.Inf(1), wantErr: ErrNonFinite},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := Sqrt(tt.x)
			assertResult(t, got, err, tt.want, tt.wantErr)
		})
	}
}

func TestOperations(t *testing.T) {
	ops := Operations()
	want := map[string]int{
		"add": 2, "subtract": 2, "multiply": 2, "divide": 2,
		"power": 2, "sqrt": 1, "percentage": 2,
	}
	if len(ops) != len(want) {
		t.Fatalf("Operations() returned %d operations, want %d", len(ops), len(want))
	}

	seen := make(map[string]bool)
	for _, op := range ops {
		if seen[op.Name] {
			t.Errorf("duplicate operation %q", op.Name)
		}
		seen[op.Name] = true

		arity, ok := want[op.Name]
		if !ok {
			t.Errorf("unexpected operation %q", op.Name)
			continue
		}
		if op.Arity != arity {
			t.Errorf("%s: Arity = %d, want %d", op.Name, op.Arity, arity)
		}
	}
}

func TestOperationApply(t *testing.T) {
	byName := make(map[string]Operation)
	for _, op := range Operations() {
		byName[op.Name] = op
	}

	tests := []struct {
		op      string
		a, b    float64
		want    float64
		wantErr error
	}{
		{op: "add", a: 1, b: 2, want: 3},
		{op: "subtract", a: 1, b: 2, want: -1},
		{op: "multiply", a: 3, b: 4, want: 12},
		{op: "divide", a: 9, b: 3, want: 3},
		{op: "divide", a: 9, b: 0, wantErr: ErrDivisionByZero},
		{op: "power", a: 3, b: 3, want: 27},
		{op: "sqrt", a: 81, b: 12345, want: 9}, // b is ignored for unary operations
		{op: "sqrt", a: -4, wantErr: ErrNegativeSqrt},
		{op: "percentage", a: 20, b: 50, want: 10},
	}

	for _, tt := range tests {
		t.Run(fmt.Sprintf("%s(%g,%g)", tt.op, tt.a, tt.b), func(t *testing.T) {
			got, err := byName[tt.op].Apply(tt.a, tt.b)
			assertResult(t, got, err, tt.want, tt.wantErr)
		})
	}
}

func assertResult(t *testing.T, got float64, err error, want float64, wantErr error) {
	t.Helper()
	if wantErr != nil {
		if !errors.Is(err, wantErr) {
			t.Fatalf("error = %v, want %v", err, wantErr)
		}
		return
	}
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if got != want {
		t.Fatalf("result = %v, want %v", got, want)
	}
	if math.Signbit(got) && got == 0 {
		t.Fatalf("result is negative zero, want positive zero")
	}
}

func ExamplePercentage() {
	result, _ := Percentage(15, 200)
	fmt.Println(result)
	// Output: 30
}

func ExampleDivide() {
	_, err := Divide(1, 0)
	fmt.Println(err)
	// Output: division by zero is undefined
}
