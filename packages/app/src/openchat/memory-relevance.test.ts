import { describe, expect, test } from "bun:test"
import { relevantMemory } from "./memory-relevance"
describe("OpenChat local memory suggestions", () => {
  test("ranks matching saved paragraphs and avoids duplicating inserted text", () => {
    const note = "Python projects use pytest.\n\nMy design palette is purple.\n\nPython tests should be isolated."
    expect(relevantMemory(note, "Python tests").map((entry) => entry.text)).toEqual(["Python tests should be isolated.", "Python projects use pytest."])
    expect(relevantMemory(note, "Python tests should be isolated.").map((entry) => entry.text)).toEqual(["Python projects use pytest."])
  })
  test("normalizes Arabic spelling and ignores unrelated text", () => {
    const note = "أُفضّل شروحات عربية قصيرة.\n\nألوان المشروع بنفسجية."
    expect(relevantMemory(note, "اريد شروحات عربية").map((entry) => entry.text)).toEqual(["أُفضّل شروحات عربية قصيرة."])
    expect(relevantMemory(note, "calculate expenses")).toEqual([])
  })
})
