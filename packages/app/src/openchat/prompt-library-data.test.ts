import { expect, test } from "bun:test"
import { MAX_TEMPLATE_TEXT, MAX_TEMPLATES, saveTemplate, searchTemplates } from "./prompt-library-data"
const entry = { id: "a", title: " Research ", text: " Find sources " }
test("prompt templates preserve text, support updates and reject duplicates and limits", () => {
  const saved = saveTemplate([], entry)!
  expect(saved).toEqual([{ id: "a", title: "Research", text: "Find sources" }])
  expect(saveTemplate(saved, { ...entry, id: "b" })).toBeUndefined()
  expect(saveTemplate(saved, { ...entry, text: "Updated" })).toEqual([{ id: "a", title: "Research", text: "Updated" }])
  expect(saveTemplate(saved, { ...entry, text: "x".repeat(MAX_TEMPLATE_TEXT + 1) })).toBeUndefined()
  const full = Array.from({ length: MAX_TEMPLATES }, (_, i) => ({ id: String(i), title: "Title " + i, text: "Template" }))
  expect(saveTemplate(full, entry)).toBeUndefined()
  expect(searchTemplates(saved, "sources")).toEqual(saved)
  expect(searchTemplates(saved, "unrelated")).toEqual([])
})
