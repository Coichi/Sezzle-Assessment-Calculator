package calc

// Operation describes one calculator operation exposed by the API.
type Operation struct {
	// Name is the URL-safe identifier used in the route, e.g. "add".
	Name string
	// Arity is the number of operands the operation takes: 1 or 2.
	Arity int

	apply func(a, b float64) (float64, error)
}

// Apply runs the operation. Unary operations ignore b.
func (o Operation) Apply(a, b float64) (float64, error) {
	return o.apply(a, b)
}

// Operations returns every supported operation in a stable order.
func Operations() []Operation {
	return []Operation{
		{Name: "add", Arity: 2, apply: Add},
		{Name: "subtract", Arity: 2, apply: Subtract},
		{Name: "multiply", Arity: 2, apply: Multiply},
		{Name: "divide", Arity: 2, apply: Divide},
		{Name: "power", Arity: 2, apply: Power},
		{Name: "sqrt", Arity: 1, apply: unary(Sqrt)},
		{Name: "percentage", Arity: 2, apply: Percentage},
	}
}

func unary(f func(float64) (float64, error)) func(a, b float64) (float64, error) {
	return func(a, _ float64) (float64, error) { return f(a) }
}
