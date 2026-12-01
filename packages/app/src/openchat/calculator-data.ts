import { Option, Schema } from "effect"

const Field = Schema.Struct({ label: Schema.String, value: Schema.Finite })
const Calculator = Schema.Struct({
  title: Schema.String,
  unit: Schema.optional(Schema.String),
  operation: Schema.Literals(["add", "subtract", "multiply", "divide", "percentOf", "percentChange"]),
  left: Field,
  right: Field,
})
const decode = Schema.decodeUnknownOption(Schema.fromJsonString(Calculator))
export type CalculatorData = typeof Calculator.Type
export const MAX_INPUT = 1e12

/** Fixed declarative operations: no dynamic JS, formula evaluation or network access. */
export function parseCalculator(source: string): CalculatorData | undefined {
  if (source.length > 4000) return
  const value = Option.getOrUndefined(decode(source))
  if (!value || !value.title.trim() || value.title.length > 150 || (value.unit?.length ?? 0) > 32) return
  if ([value.left, value.right].some((field) => !field.label.trim() || field.label.length > 100 || Math.abs(field.value) > MAX_INPUT)) return
  return value
}

export function calculate(operation: CalculatorData["operation"], left: number, right: number): number | undefined {
  if (![left, right].every((n) => Number.isFinite(n) && Math.abs(n) <= MAX_INPUT)) return
  let result: number
  switch (operation) {
    case "add": result = left + right; break
    case "subtract": result = left - right; break
    case "multiply": result = left * right; break
    case "divide": if (right === 0) return; result = left / right; break
    case "percentOf": result = left * right / 100; break
    case "percentChange": if (left === 0) return; result = (right - left) / Math.abs(left) * 100; break
  }
  return Number.isFinite(result) ? result : undefined
}
