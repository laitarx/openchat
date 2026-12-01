import { describe, expect, test } from "bun:test"
import { calculate, parseCalculator } from "./calculator-data"

describe("OpenChat declarative calculator", () => {
  test("checks operation and bounded inputs", () => {
    const base = { title: "Total", left: { label: "Price", value: 10 }, right: { label: "Count", value: 5 } }
    expect(parseCalculator(JSON.stringify({ ...base, operation: "multiply" }))?.operation).toBe("multiply")
    expect(parseCalculator(JSON.stringify({ ...base, operation: "eval" }))).toBeUndefined()
    expect(parseCalculator(JSON.stringify({ ...base, operation: "add", left: { label: "Price", value: 1e13 } }))).toBeUndefined()
  })
  test("handles percentages, signed values and invalid arithmetic", () => {
    expect(calculate("percentOf", 15, 200)).toBe(30)
    expect(calculate("percentChange", 100, 125)).toBe(25)
    expect(calculate("subtract", -5, 3)).toBe(-8)
    expect(calculate("divide", 10, 0)).toBeUndefined()
    expect(calculate("percentChange", 0, 10)).toBeUndefined()
    expect(calculate("add", Infinity, 3)).toBeUndefined()
  })
})
