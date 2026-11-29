import { describe, expect, test } from "bun:test"
import { encodeNoteBackup, parseNoteBackup } from "./note-backup"
describe("OpenChat note backup", () => {
  test("round-trips Unicode and separates personal from project backup types", () => {
    const json = encodeNoteBackup("personal", "تفضيلات\nPython")
    expect(parseNoteBackup(json, "personal")).toBe("تفضيلات\nPython")
    expect(parseNoteBackup(json, "project")).toBeUndefined()
  })
  test("rejects malformed and oversized input", () => {
    expect(parseNoteBackup("not JSON", "personal")).toBeUndefined()
    expect(parseNoteBackup(JSON.stringify({ format: "openchat-note-v1", kind: "personal", text: "x".repeat(4001) }), "personal")).toBeUndefined()
    expect(parseNoteBackup(encodeNoteBackup("project", ""), "project")).toBe("")
  })
})
