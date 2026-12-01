import { describe, expect, test } from "bun:test"
import { MAX_DRAFT, parseWriting, writingFilename } from "./writing-data"
describe("OpenChat writing draft", () => {
  test("validates Unicode text and supported formats", () => {
    const item = { title: "رسالة", text: "مرحبًا", format: "markdown" as const }
    expect(parseWriting(JSON.stringify(item))).toEqual(item)
    expect(writingFilename("markdown")).toBe("openchat-draft.md")
    expect(writingFilename("text")).toBe("openchat-draft.txt")
  })
  test("rejects unsupported or oversized data", () => {
    expect(parseWriting(JSON.stringify({ title: "Draft", text: "hi", format: "html" }))).toBeUndefined()
    expect(parseWriting(JSON.stringify({ title: "Draft", text: "x".repeat(MAX_DRAFT + 1), format: "text" }))).toBeUndefined()
    expect(parseWriting("not json")).toBeUndefined()
  })
})
