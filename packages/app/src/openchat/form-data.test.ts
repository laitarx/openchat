import { describe, expect, test } from "bun:test"
import { formAnswers, initialFormValues, parseForm } from "./form-data"

describe("OpenChat declarative forms", () => {
  const source = { title: "Review", fields: [
    { id: "name", label: "Name", type: "text", required: true },
    { id: "price", label: "Price", type: "number" },
    { id: "plan", label: "Plan", type: "choice", options: ["A", "B"] },
    { id: "accept", label: "Accept", type: "checkbox", required: true },
  ] }
  test("validates required answers and serializes only declared typed fields", () => {
    const form = parseForm(JSON.stringify(source))!
    expect(initialFormValues(form)).toEqual(["", "", "", false])
    expect(formAnswers(form, ["", "", "", false])).toBeUndefined()
    expect(formAnswers(form, ["x", "Infinity", "A", true])).toBeUndefined()
    expect(formAnswers(form, ["x", "0x10", "A", true])).toBeUndefined()
    expect(formAnswers(form, ["x", "5", "C", true])).toBeUndefined()
    expect(formAnswers(form, ["x", "5", "B", false])).toBeUndefined()
    expect(formAnswers(form, ["مرحبًا", "-2.5", "B", true, "ignored"])).toEqual({ name: "مرحبًا", price: -2.5, plan: "B", accept: true })
    expect(formAnswers(form, ["x", "", "", true])).toEqual({ name: "x", price: null, plan: null, accept: true })
  })
  test("rejects duplicate identifiers, unsafe keys, invalid choices and oversized forms", () => {
    for (const fields of [
      [source.fields[0], source.fields[0]],
      [{ ...source.fields[0], id: "__proto__" }],
      [{ ...source.fields[0], id: "constructor" }],
      [{ ...source.fields[0], type: "html" }],
      [{ ...source.fields[2], options: ["A", "A"] }],
      Array.from({ length: 13 }, (_, i) => ({ ...source.fields[0], id: "item" + i })),
    ]) expect(parseForm(JSON.stringify({ title: "Invalid", fields }))).toBeUndefined()
  })
})
