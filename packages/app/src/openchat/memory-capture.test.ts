import { describe, expect, test } from "bun:test"
import { appendCandidate, memoryCandidate } from "./memory-capture"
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
