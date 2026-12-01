import { expect, test } from "bun:test"
import { taskIDs, taskModelAvailable, taskModelChoice, taskModelKey, taskStarter } from "./task-models"

test("task model presets use exact provider and model IDs and never substitute a different provider", () => {
  const models = [{ id: "same", provider: { id: "free" } }, { id: "same", provider: { id: "paid" } }]
  const free = { providerID: "free", modelID: "same" }
  const paid = { providerID: "paid", modelID: "same" }
  expect(taskModelKey(free)).not.toBe(taskModelKey(paid))
  expect(taskModelAvailable(free, models)).toBe(true)
  expect(taskModelAvailable(free, models.slice(1))).toBe(false)
  expect(taskModelChoice(taskModelKey(free), models.slice(1))).toBeUndefined()
  expect(taskModelChoice(taskModelKey(paid), models)).toEqual(paid)
  expect(new Set(taskIDs).size).toBe(taskIDs.length)
})

test("each task has a nonempty bilingual draft starter", () => {
  for (const task of taskIDs) {
    expect(taskStarter(task, "en").length).toBeGreaterThan(0)
    expect(taskStarter(task, "ar").length).toBeGreaterThan(0)
  }
})
