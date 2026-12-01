import { describe, expect, test } from "bun:test"
import { insertNote, MAX_NOTE_LENGTH } from "./context"

describe("explicit OpenChat context", () => {
  test("inserts a note into an empty draft", () => {
    expect(insertNote([], "  preference  ", "Memory")).toEqual([
      { type: "text", content: "Memory\npreference", start: 0, end: 17 },
    ])
  })

  test("keeps existing text and its offsets", () => {
    const prompt = [{ type: "text" as const, content: "Ask", start: 0, end: 3 }]
    expect(insertNote(prompt, "note", "Project")).toEqual([
      ...prompt,
      { type: "text", content: "\n\n", start: 3, end: 5 },
      { type: "text", content: "Project\nnote", start: 5, end: 17 },
    ])
    expect(prompt).toHaveLength(1)
  })

  test("ignores blank notes and caps their length", () => {
    expect(insertNote([], " ", "Memory")).toEqual([])
    expect(insertNote([], "x".repeat(MAX_NOTE_LENGTH + 1), "M")).toEqual([
      { type: "text", content: "M\n" + "x".repeat(MAX_NOTE_LENGTH), start: 0, end: MAX_NOTE_LENGTH + 2 },
    ])
  })
})
