import { readFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"
import { timelinePresets } from "@opencode/session-ui/timeline/detail"
import { assistantMessage, partUpdated, setupTimeline, textPart, toolPart, userMessage, userText } from "../utils/timeline"

test("keeps shell and question failures in their Used group", async ({ page }) => {
  const shellID = "prt_transition_error_shell"
  const questionID = "prt_transition_error_question"

  const timeline = await setupTimeline(page, {
    settings: { timelineDetail: timelinePresets[2].value },
    messages: [
      userMessage(),
      assistantMessage(
        [
          toolPart(shellID, "shell", "streaming", { command: "exit 1" }),
          toolPart(questionID, "question", "streaming", questionInput()),
        ],
        { completed: false },
      ),
    ],
  })

  const group = page.locator('[data-component="collapsed-tool-group"]')
  const used = group.locator(':scope > [data-component="collapsible"] > [data-slot="collapsible-trigger"]')
  await used.click()
  await expect(page.locator(`[data-timeline-part-id="${questionID}"]`)).toHaveCount(0)
  await timeline.send(partUpdated(toolPart(shellID, "shell", "running", { command: "exit 1" })))
  await expect(page.locator(`[data-timeline-part-id="${shellID}"]`)).toContainText("exit 1")
  await timeline.send(partUpdated(toolPart(questionID, "question", "running", questionInput())))
  await expect(page.locator(`[data-timeline-part-id="${questionID}"]`)).toHaveCount(0)
  await timeline.send(
    partUpdated(
      toolPart(
        shellID,
        "shell",
        "completed",
        { command: "exit 1" },
        { output: "Command exited 1", metadata: { exit: 1 } },
      ),
    ),
  )
  await timeline.send(
    partUpdated(
      toolPart(questionID, "question", "error", questionInput(), { error: "The user dismissed this question" }),
    ),
  )

  await expect(group).toHaveAttribute("data-timeline-part-ids", `${shellID},${questionID}`)
  await expect(used).toHaveAttribute("aria-expanded", "true")
  const shell = group.locator(`[data-timeline-part-id="${shellID}"]`)
  await expect(shell.locator('[data-slot="collapsible-trigger"]')).toHaveAttribute("aria-expanded", "false")
  await shell.locator('[data-slot="collapsible-trigger"]').click()
  await expect(shell).toContainText("Command exited 1")
  const question = group.locator(`[data-timeline-part-id="${questionID}"]`)
  await expect(question).toContainText(/dismissed/i)
})

test("keeps rendering when a plugin tool reports progress metadata that is not an object", async ({ page }) => {
  const toolID = "prt_plugin_progress"
  const input = { prompt: "a cat" }

  const timeline = await setupTimeline(page, {
    messages: [
      userMessage(),
      assistantMessage([toolPart(toolID, "plugin_imagegen", "running", input)], { completed: false }),
    ],
  })

  await page
    .locator(
      '[data-component="collapsed-tool-group"] > [data-component="collapsible"] > [data-slot="collapsible-trigger"]',
    )
    .click()
  await timeline.waitForPart(toolID)

  const progress = partUpdated(
    toolPart(toolID, "plugin_imagegen", "running", input, { metadata: { status: "x" } }),
  ).find((event) => event.type === "session.tool.progress")!

  // Plugin tools are untyped at runtime, and the server forwards progress metadata as sent, so the
  // frame is written raw to skip the harness's event validation.
  await timeline.transport.writeRaw(
    `data: ${JSON.stringify({ ...progress, data: { ...progress.data, metadata: "polling" } })}\n\n`,
  )
  await timeline.send(partUpdated(textPart("prt_plugin_progress_text", "Still polling the image task.")))

  await expect(page.getByText("Still polling the image task.")).toBeVisible()
  await expect(page.locator(`[data-timeline-part-id="${toolID}"]`)).toBeVisible()
  await expect(page.getByRole("heading", { name: "Something went wrong" })).toHaveCount(0)
})

function questionInput() {
  return { questions: [{ header: "Stability", question: "Keep it stable?", options: [] }] }
}

test("OpenChat: completed chart fences render sortable values without executing code", async ({ page }) => {
  await setupTimeline(page, {
    locale: "en",
    messages: [
      userMessage(),
      assistantMessage([textPart("prt_openchat_chart", "```openchat-chart\n{\"title\":\"Quarterly results\",\"unit\":\"SAR\",\"data\":[{\"label\":\"Q1\",\"value\":-5},{\"label\":\"Q2\",\"value\":15}]}\n```")]),
    ],
  })
  const chart = page.getByRole("region", { name: "Quarterly results", exact: true })
  await expect(chart).toBeVisible()
  await chart.getByRole("button", { name: "Table", exact: true }).click()
  await expect(chart.getByRole("row").nth(1)).toContainText("Q1")
  await chart.getByRole("button", { name: "Sort by value", exact: true }).click()
  await expect(chart.getByRole("row").nth(1)).toContainText("Q2")
  await expect(chart.getByRole("row").nth(1)).toContainText("15")
})

test("OpenChat: calculator updates locally and resets its inputs", async ({ page }) => {
  await setupTimeline(page, {
    locale: "en",
    messages: [
      userMessage(),
      assistantMessage([textPart("prt_openchat_calculator", "```openchat-calculator\n{\"title\":\"Cost calculator\",\"unit\":\"SAR\",\"operation\":\"multiply\",\"left\":{\"label\":\"Price\",\"value\":20},\"right\":{\"label\":\"Quantity\",\"value\":3}}\n```")]),
    ],
  })
  const calculator = page.getByRole("region", { name: "Cost calculator", exact: true })
  await expect(calculator.getByRole("status")).toHaveText("60 SAR")
  await calculator.getByRole("spinbutton", { name: "B · Quantity" }).fill("4")
  await expect(calculator.getByRole("status")).toHaveText("80 SAR")
  await calculator.getByRole("button", { name: "Reset", exact: true }).click()
  await expect(calculator.getByRole("status")).toHaveText("60 SAR")
})

test("OpenChat: editable writing draft downloads actual edited text and resets", async ({ page }) => {
  await setupTimeline(page, {
    locale: "en",
    messages: [userMessage(), assistantMessage([textPart("prt_openchat_writing", "```openchat-writing\n{\"title\":\"Editable letter\",\"format\":\"markdown\",\"text\":\"Original paragraph\"}\n```")])],
  })
  const draft = page.getByRole("region", { name: "Editable letter", exact: true })
  const editor = draft.getByRole("textbox", { name: "Editable draft", exact: true })
  await expect(editor).toHaveValue("Original paragraph")
  await editor.fill("Edited paragraph\nمرحبًا")
  await expect(draft.getByText("Edited locally", { exact: true })).toBeVisible()
  const downloaded = page.waitForEvent("download")
  await draft.getByRole("button", { name: "Save draft", exact: true }).click()
  const file = await downloaded
  expect(file.suggestedFilename()).toBe("openchat-draft.md")
  const path = await file.path()
  expect(await readFile(path!, "utf8")).toBe("Edited paragraph\nمرحبًا")
  await draft.getByRole("button", { name: "Reset draft", exact: true }).click()
  await expect(editor).toHaveValue("Original paragraph")
})

test("OpenChat: explicit memory request from the last message requires review and save", async ({ page }) => {
  await setupTimeline(page, {
    locale: "en",
    messages: [userMessage([userText("Remember that I prefer short replies.")]), assistantMessage([textPart("prt_openchat_remember", "Understood.")])],
  })
  async function openMemory() {
    await page.keyboard.press("ControlOrMeta+K")
    const palette = page.getByRole("dialog")
    await palette.getByRole("combobox").fill("Memory & project instructions")
    await palette.getByRole("option", { name: /Memory & project instructions/ }).click()
  }
  await openMemory()
  const personal = page.getByRole("group", { name: "Personal memory", exact: true })
  const note = personal.getByRole("textbox", { name: "Personal memory", exact: true })
  await expect(note).toHaveValue("")
  await expect(personal.getByRole("region", { name: "Memory request from your last visible message" })).toContainText("I prefer short replies.")
  await personal.getByRole("button", { name: "Add to note for review" }).click()
  await expect(note).toHaveValue("I prefer short replies.")
  await expect(personal.getByText(/Unsaved changes/)).toBeVisible()
  await personal.getByRole("button", { name: "Save locally", exact: true }).click()
  await expect(personal.getByText(/Saved note/)).toBeVisible()
  await page.reload()
  await expect(page.locator('[data-component="composer-editor"]')).toBeEditable()
  await openMemory()
  await expect(note).toHaveValue("I prefer short replies.")
  await expect(personal.getByRole("button", { name: "Add to note for review" })).toBeDisabled()
})

test("OpenChat: conversation file library downloads saved tool result bytes", async ({ page }) => {
  const assistant = assistantMessage([])
  assistant.content.push({
    type: "tool", id: "prt_openchat_document", name: "openchat_documents",
    state: { status: "completed", input: {}, content: [{ type: "file", uri: "data:text/plain;base64,SGVsbG8gT3BlbkNoYXQ=", mime: "text/plain", name: "report.txt" }] },
    time: { created: assistant.time.created },
  })
  await setupTimeline(page, { locale: "en", sessionMessages: [userMessage(), assistant] })
  await page.keyboard.press("ControlOrMeta+K")
  const palette = page.getByRole("dialog")
  await palette.getByRole("combobox").fill("Conversation files")
  await palette.getByRole("option", { name: /Conversation files/ }).click()
  const library = page.getByRole("dialog", { name: "Conversation files" })
  await library.getByRole("button", { name: "Load file: report.txt", exact: true }).click()
  await expect(library.getByRole("status")).toHaveText("Ready to download")
  const downloaded = page.waitForEvent("download")
  await library.getByRole("link", { name: "Download file" }).click()
  const file = await downloaded
  expect(file.suggestedFilename()).toBe("report.txt")
  expect(await readFile((await file.path())!, "utf8")).toBe("Hello OpenChat")
})

test("OpenChat: export readable conversation text without tool outputs", async ({ page }) => {
  await setupTimeline(page, { locale: "en", messages: [
    userMessage([userText("My question مرحبًا")]),
    assistantMessage([textPart("prt_export_text", "A visible answer"), toolPart("prt_export_private", "shell", "completed", { command: "private command" }, { output: "private result" })]),
  ] })
  const downloaded = page.waitForEvent("download")
  await page.keyboard.press("ControlOrMeta+K")
  const palette = page.getByRole("dialog")
  await palette.getByRole("combobox").fill("Export conversation text")
  await palette.getByRole("option", { name: /Export conversation text/ }).click()
  const file = await downloaded
  const content = await readFile((await file.path())!, "utf8")
  expect(content).toContain("My question مرحبًا")
  expect(content).toContain("A visible answer")
  expect(content).not.toContain("private command")
  expect(content).not.toContain("private result")
})

test("OpenChat: document export uses authenticated blob download", async ({ page }) => {
  const assistant = assistantMessage([])
  const id = "blob_0123456789abABCDEFGHIJKLMN"
  const bytes = Buffer.from("PK\u0003\u0004example-document-bytes")
  assistant.content.push({
    type: "tool", id: "prt_document_export", name: "openchat_documents_export_document",
    state: { status: "completed", input: {}, content: [{ type: "text", text: "Document available" }], metadata: {
      openchatDownload: { id, name: "report.docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", bytes: bytes.length },
    } }, time: { created: assistant.time.created },
  })
  await setupTimeline(page, { locale: "en", sessionMessages: [userMessage(), assistant] })
  let requests = 0
  await page.route("**/api/experimental/blob/" + id, async route => {
    requests++
    await route.fulfill({ status: 200, contentType: "application/octet-stream", body: bytes, headers: { "access-control-allow-origin": "*" } })
  })
  await page.keyboard.press("ControlOrMeta+K")
  const palette = page.getByRole("dialog")
  await palette.getByRole("combobox").fill("Conversation files")
  await palette.getByRole("option", { name: /Conversation files/ }).click()
  const library = page.getByRole("dialog", { name: "Conversation files" })
  expect(requests).toBe(0)
  await library.getByRole("button", { name: "Load file: report.docx" }).click()
  await expect(library.getByRole("status")).toHaveText("Ready to download")
  const downloaded = page.waitForEvent("download")
  await library.getByRole("link", { name: "Download file" }).click()
  const file = await downloaded
  expect(file.suggestedFilename()).toBe("report.docx")
  expect(await readFile((await file.path())!)).toEqual(bytes)
  expect(requests).toBe(1)
})

test("OpenChat: searchable file history includes actual user attachment bytes", async ({ page }) => {
  const user = userMessage([userText("Read this file")])
  user.files = [{ name: "input.txt", mime: "text/plain", data: Buffer.from("My attached text").toString("base64"), source: { type: "inline" } }]
  await setupTimeline(page, { locale: "en", sessionMessages: [user, assistantMessage([textPart("prt_file_history", "Done")])] })
  await page.keyboard.press("ControlOrMeta+K")
  const palette = page.getByRole("dialog")
  await palette.getByRole("combobox").fill("Conversation files")
  await palette.getByRole("option", { name: /Conversation files/ }).click()
  const library = page.getByRole("dialog", { name: "Conversation files" })
  await library.getByRole("button", { name: "Load full history" }).click()
  await expect(library.getByText("Full history loaded", { exact: true })).toBeVisible()
  await library.getByRole("textbox", { name: "Search files" }).fill("no-match")
  await expect(library.getByRole("button", { name: "Load file: input.txt" })).toHaveCount(0)
  await library.getByRole("textbox", { name: "Search files" }).fill("input")
  await library.getByRole("button", { name: "Load file: input.txt" }).click()
  await expect(library.getByRole("status")).toHaveText("Ready to download")
  const downloaded = page.waitForEvent("download")
  await library.getByRole("link", { name: "Download file" }).click()
  const file = await downloaded
  expect(file.suggestedFilename()).toBe("input.txt")
  expect(await readFile((await file.path())!, "utf8")).toBe("My attached text")
})

test("OpenChat: interactive quiz grades answers locally and resets", async ({ page }) => {
  const quiz = { title: "Quick quiz", questions: [{question:"Two plus two?",options:["3","4"],correct:1,explanation:"2 + 2 = 4"},{question:"Largest number?",options:["9","5"],correct:0}] }
  await setupTimeline(page, { locale: "en", messages: [userMessage(), assistantMessage([textPart("prt_quiz", "~~~openchat-quiz\n" + JSON.stringify(quiz) + "\n~~~")])] })
  const section = page.getByRole("region", { name: "Quick quiz" })
  await expect(section.getByRole("button", {name:"Grade quiz"})).toBeDisabled()
  await section.getByRole("radio", {name:"4", exact:true}).check()
  await section.getByRole("radio", {name:"5", exact:true}).check()
  await section.getByRole("button", {name:"Grade quiz"}).click()
  await expect(section.getByRole("status")).toHaveText("Score: 1/2")
  await expect(section.getByText("Correct answer: 9")).toBeVisible()
  await section.getByRole("button", {name:"Try again"}).click()
  await expect(section.getByRole("button", {name:"Grade quiz"})).toBeDisabled()
  await expect(section.getByRole("radio", {name:"4", exact:true})).not.toBeChecked()
})

test("OpenChat: interactive form validates and reviews local answers without executing markup", async ({ page }) => {
  const form = { title: "Project intake", fields: [
    { id: "name", label: "Project name", type: "text", required: true },
    { id: "budget", label: "Budget", type: "number" },
    { id: "style", label: "Style", type: "choice", options: ["Simple", "<img src=x onerror=alert(1)>"] },
  ] }
  await setupTimeline(page, { locale: "en", messages: [userMessage(), assistantMessage([textPart("prt_form", "~~~openchat-form\n" + JSON.stringify(form) + "\n~~~")])] })
  const section = page.getByRole("region", { name: "Project intake" })
  const review = section.getByRole("button", { name: "Review answers" })
  await expect(review).toBeDisabled()
  await section.getByRole("textbox", { name: /Project name/ }).fill("OpenChat")
  await section.getByRole("spinbutton", { name: "Budget" }).fill("25")
  await section.getByRole("combobox", { name: "Style" }).selectOption("Simple")
  await review.click()
  const result = section.getByRole("textbox", { name: "Answers JSON (copy manually)" })
  await expect(result).toHaveValue(JSON.stringify({ name: "OpenChat", budget: 25, style: "Simple" }, null, 2))
  await section.getByRole("combobox", { name: "Style" }).selectOption("<img src=x onerror=alert(1)>")
  await expect(result).toHaveCount(0)
  await review.click()
  await expect(result).toHaveValue(JSON.stringify({ name: "OpenChat", budget: 25, style: "<img src=x onerror=alert(1)>" }, null, 2))
  await expect(section.locator("img")).toHaveCount(0)
  await section.getByRole("button", { name: "Reset form" }).click()
  await expect(review).toBeDisabled()
  await expect(result).toHaveCount(0)
})

test("OpenChat: generated media uses authenticated blob storage and previews original bytes", async ({ page }) => {
  const assistant = assistantMessage([])
  const id = "blob_0123456789abABCDEFGHIJKLMN"
  const bytes = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jD1sAAAAASUVORK5CYII=", "base64")
  assistant.content.push({
    type: "tool", id: "prt_generated_media", name: "comfyui_comfy_download",
    state: { status: "completed", input: {}, content: [{ type: "text", text: "Media available" }], metadata: {
      openchatDownload: { id, name: "generated.png", mime: "image/png", bytes: bytes.length },
    } }, time: { created: assistant.time.created },
  })
  await setupTimeline(page, { locale: "en", sessionMessages: [userMessage(), assistant] })
  let requests = 0
  await page.route("**/api/experimental/blob/" + id, async route => {
    requests++
    await route.fulfill({ contentType: "image/png", body: bytes })
  })
  await page.keyboard.press("ControlOrMeta+K")
  const palette = page.getByRole("dialog")
  await palette.getByRole("combobox").fill("Conversation files")
  await palette.getByRole("option", { name: /Conversation files/ }).click()
  const library = page.getByRole("dialog")
  await library.getByRole("button", { name: "Load file: generated.png", exact: true }).click()
  await expect(library.getByRole("status")).toHaveText("Ready to download")
  await expect(library.getByRole("img", { name: "generated.png" })).toHaveAttribute("src", /^blob:/)
  const downloaded = page.waitForEvent("download")
  await library.getByRole("link", { name: "Download file" }).click()
  const file = await downloaded
  expect(file.suggestedFilename()).toBe("generated.png")
  expect(await readFile((await file.path())!)).toEqual(bytes)
  expect(requests).toBe(1)
})
