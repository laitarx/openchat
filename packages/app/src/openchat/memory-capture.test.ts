import { describe, expect, test } from "bun:test"
import { appendCandidate, mergeImportedMemory, memoryCandidate, memoryEntries, removeMemoryEntry, reconcileNoteDraft } from "./memory-capture"
describe("OpenChat explicit memory capture", () => {
  test("only recognizes explicit English and Arabic requests", () => {
    expect(memoryCandidate("Remember that I prefer short replies.")).toBe("I prefer short replies.")
    expect(memoryCandidate("تذكّر أنني أحب الشرح المبسط")).toBe("أحب الشرح المبسط")
    expect(memoryCandidate("تذكر أن الشرح المختصر أفضل")).toBe("الشرح المختصر أفضل")
    expect(memoryCandidate("احفظ في الذاكرة: أفضل العربية")).toBe("أفضل العربية")
    for (const text of ["What do you remember?", "I like Python", "Remember: \nOther message", "Remember that my password is abc", "Remember: " + "a".repeat(501)])
      expect(memoryCandidate(text)).toBeUndefined()
  })
  test("appends without silently truncating or duplicating", () => {
    expect(appendCandidate("First", "Second")).toBe("First\n\nSecond")
    expect(appendCandidate("First\n\nSecond", "Second")).toBeUndefined()
    expect(appendCandidate("x".repeat(4000), "More")).toBeUndefined()
  })
})

describe("OpenChat memory management", () => {
  test("individual removal matches whole paragraphs, including repeated entries", () => {
    const note = "Keep Python\n\nPython\n\nأحب العربية\n\nPython"
    expect(memoryEntries(note)).toEqual(["Keep Python", "Python", "أحب العربية"])
    expect(removeMemoryEntry(note, "Python")).toBe("Keep Python\n\nأحب العربية")
  })
  test("clean editors refresh while dirty editors retain their edits on remote changes", () => {
    const clean = { text: "Old", base: "Old" }
    const dirty = { text: "Unsaved", base: "Old" }
    expect(reconcileNoteDraft(clean, "New")).toEqual({ text: "New", base: "New" })
    expect(reconcileNoteDraft(dirty, "New")).toBe(dirty)
    expect(reconcileNoteDraft(dirty, "Unsaved")).toEqual({ text: "Unsaved", base: "Unsaved" })
  })
})

test("import merges only reviewed text and never truncates an over-limit note", () => {
  expect(mergeImportedMemory("Prefer Arabic", "Prefer Arabic\r\n\r\nPrefer short replies")).toBe("Prefer Arabic\n\nPrefer short replies")
  expect(mergeImportedMemory("x".repeat(3999), "more")).toBeUndefined()
  expect(mergeImportedMemory("First", "")).toBeUndefined()
  expect(mergeImportedMemory("First", "a\u0000b")).toBeUndefined()
})
