import { readFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"
import { openDraft } from "../utils/workspace"

test.use({
  permissions: ["microphone"],
  launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
})

test("OpenChat: record microphone audio locally and download real PCM WAV", async ({ page }) => {
  await openDraft(page, { name: "AudioRecorder", seed: { locale: "en" } })
  await page.getByText("Tools & integrations", { exact: true }).click()
  await page.getByRole("button", { name: "Record audio locally", exact: true }).click()
  const dialog = page.getByRole("dialog", { name: "Record audio locally" })
  const input = dialog.getByRole("combobox", { name: "Microphone input" })
  await expect(input).toBeVisible()
  await expect.poll(() => input.getByRole("option").count()).toBeGreaterThan(1)
  await dialog.getByRole("button", { name: "Start microphone" }).click()
  await expect(dialog.getByRole("status")).toContainText("Recording (maximum 60 seconds)")
  // Wait for a real recorded chunk from Chromium's synthetic microphone.
  await page.waitForTimeout(900)
  await dialog.getByRole("button", { name: "Stop recording" }).click()
  await expect(dialog.getByRole("status")).toHaveText("Recording ready")
  const promise = page.waitForEvent("download")
  await dialog.getByRole("button", { name: "Download WAV" }).click()
  const file = await promise
  const data = await readFile((await file.path())!)
  expect(file.suggestedFilename()).toBe("openchat-recording.wav")
  expect(data.subarray(0, 4).toString()).toBe("RIFF")
  expect(data.subarray(8, 12).toString()).toBe("WAVE")
  expect(data.readUInt16LE(20)).toBe(1)
  expect(data.readUInt32LE(24)).toBe(16000)
  expect(data.length).toBeGreaterThan(44)
  await dialog.getByRole("button", { name: "Discard recording" }).click()
  await expect(dialog.getByRole("button", { name: "Download WAV" })).toBeDisabled()
})
