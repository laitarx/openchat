import { expect, test } from "bun:test"
import { openchatDownload } from "../../src/tool/openchat-download.js"
import path from "node:path"
import { BlobStore } from "@opencode/core/blob-store"
import { ConfigMCP } from "@opencode/schema/config/mcp"
import { Permission } from "@opencode/core/permission"
import { Session } from "@opencode/core/session"
import { Effect, Layer } from "effect"
import { tmpdirScoped } from "../fixture/tmpdir"
import { testEffect } from "../lib/effect"
import { permissionLayer } from "../lib/permission"
import { executeTool, toolIdentity, waitForTool } from "../lib/tool"
import { world, until } from "./harness"

const it = testEffect(Layer.empty)
const python = process.env.OPENCHAT_TEST_PYTHON
const script = path.resolve(import.meta.dir, "../../../../integrations/documents/server.py")
const sessionID = Session.ID.make("ses_openchat_documents")

;(python ? it.live : it.live.skip)(
  "OpenChat documents: real Python MCP process through the OpenCode tool registry with permission enforcement",
  () =>
    Effect.gen(function* () {
      const dir = yield* tmpdirScoped("openchat-mcp-documents-")
      const asked: Permission.AssertInput[] = []
      let allow = false
      const permissions = permissionLayer({
        assert: (input) =>
          Effect.suspend(() => {
            asked.push(input)
            return allow
              ? Effect.void
              : Effect.fail(new Permission.BlockedError({
                  rules: [],
                  permission: input.action,
                  resources: [...input.resources],
                  reason: "Document tool not approved",
                }))
          }),
      })
      const server = new ConfigMCP.Local({
        type: "local",
        protocol: "legacy",
        command: [python!, script],
        environment: { OPENCHAT_DOCUMENT_ROOT: dir.path, OPENCHAT_PDF_FONT: "" },
        codemode: false,
      })
      const place = yield* (yield* world).open({ directory: dir.path, servers: { openchat_documents: server }, permission: permissions })
      expect((yield* place.settled("openchat_documents")).status).toBe("connected")
      yield* place.mcpTool.flush
      const call = (tool: string, input: Record<string, unknown>) =>
        executeTool(place.tools, {
          sessionID,
          ...toolIdentity,
          call: { type: "tool-call", id: "call_" + tool, name: "openchat_documents_" + tool, input },
        })
      yield* waitForTool(place.tools, "openchat_documents_create_document")
      const denied = yield* call("create_document", { name: "denied.md", title: "Denied", paragraphs: ["No write"], confirmed: true })
      expect(denied.status).toBe("error")
      expect(denied.error?.message).toBe("Document tool not approved")
      expect(yield* Effect.promise(() => Bun.file(path.join(dir.path, "denied.md")).exists())).toBe(false)
      expect(asked.at(-1)).toMatchObject({ action: "openchat_documents_create_document", sessionID })
      allow = true
      const created = yield* call("create_document", { name: "report.docx", title: "Report", paragraphs: ["Real OpenCode MCP transport"], confirmed: true })
      expect(created.status).toBe("completed")
      expect(yield* Effect.promise(() => Bun.file(path.join(dir.path, "report.docx")).exists())).toBe(true)
      const exported = yield* call("export_document", { name: "report.docx", confirmed: true })
      expect(exported.status).toBe("completed")
      expect(exported.metadata?.openchatDownload).toMatchObject({
        name: "report.docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      })
      const download = exported.metadata?.openchatDownload
      const stored = yield* place.blobs.read(BlobStore.ID.make(download.id))
      const actual = yield* Effect.promise(() => Bun.file(stored.path).arrayBuffer())
      const original = yield* Effect.promise(() => Bun.file(path.join(dir.path, "report.docx")).arrayBuffer())
      expect(Buffer.from(actual)).toEqual(Buffer.from(original))
      expect(exported.content).toEqual([expect.objectContaining({ type: "text", text: expect.stringContaining("Conversation files") })])
      const read = yield* call("read_document", { name: "report.docx" })
      expect(read.status).toBe("completed")
      expect(JSON.stringify(read)).toContain("Real OpenCode MCP transport")
      expect((yield* call("create_spreadsheet", { name: "sales.xlsx", headers: ["Group", "Amount"], rows: [["A", 10], ["A", 5]], confirmed: true })).status).toBe("completed")
      const grouped = yield* call("group_table", { name: "sales.xlsx", group: "Group", value: "Amount" })
      expect(grouped.status).toBe("completed")
      expect(JSON.stringify(grouped)).toContain('"value":15')
      expect((yield* call("create_pdf", { name: "report.pdf", title: "Report", paragraphs: ["PDF via registry"], confirmed: true })).status).toBe("completed")
      expect(JSON.stringify(yield* call("read_document", { name: "report.pdf" }))).toContain("PDF via registry")
      yield* place.configure({ servers: { openchat_documents: new ConfigMCP.Local({ ...server, disabled: true }) } })
      yield* until("disabled document connector", place.status("openchat_documents"), (status) => status?.status === "disabled")
      yield* place.mcpTool.flush
      yield* until("removed tool catalog", place.tools.list(), (tools) => !tools.some((tool) => tool.id.startsWith("openchat_documents_")))
    }),
  30_000,
)

test("OpenChat media download accepts only scoped tools and matched resource MIME", () => {
  const part = { type: "media" as const, uri: "openchat-download://media/generated.mp4", mimeType: "video/mp4", data: "aGVsbG8=" }
  expect(openchatDownload("comfyui", "comfy_download", [part])).toMatchObject({ name: "generated.mp4", mime: "video/mp4", bytes: Buffer.from("hello"), kind: "media" })
  expect(openchatDownload("other", "comfy_download", [part])).toBeUndefined()
  expect(openchatDownload("comfyui", "comfy_preview", [part])).toBeUndefined()
  expect(openchatDownload("documents", "export_document", [part])).toBeUndefined()
  expect(openchatDownload("comfyui", "comfy_download", [{ ...part, mimeType: "text/html" }])).toBeUndefined()
  expect(openchatDownload("comfyui", "comfy_download", [{ ...part, uri: "openchat-download://media/%2e%2e%2fsecret.mp4" }])).toBeUndefined()
  expect(openchatDownload("comfyui", "comfy_download", [{ ...part, data: "bad!" }])).toBeUndefined()
  expect(openchatDownload("comfyui", "comfy_download", [part, part])).toBeUndefined()
})

;(python && process.env.OPENCHAT_TEST_ESPEAK === "1" ? it.live : it.live.skip)(
  "OpenChat speech: synthesize real WAV via MCP, store download-only bytes and enforce permission",
  () => Effect.gen(function* () {
    const dir = yield* tmpdirScoped("openchat-mcp-speech-")
    let allow = false
    const permissions = permissionLayer({
      assert: (input) => allow ? Effect.void : Effect.fail(new Permission.BlockedError({
        rules: [], permission: input.action, resources: [...input.resources], reason: "Speech tool not approved",
      })),
    })
    const server = new ConfigMCP.Local({
      type: "local", protocol: "legacy",
      command: [python!, path.resolve(import.meta.dir, "../../../../integrations/speech/server.py")],
      environment: { OPENCHAT_AUDIO_ROOT: dir.path }, codemode: false,
    })
    const place = yield* (yield* world).open({ directory: dir.path, servers: { openchat_speech: server }, permission: permissions })
    expect((yield* place.settled("openchat_speech")).status).toBe("connected")
    yield* place.mcpTool.flush
    const speak = (confirmed: boolean) => executeTool(place.tools, {
      sessionID, ...toolIdentity,
      call: { type: "tool-call", id: "call_speak", name: "openchat_speech_speak_local",
        input: { text: "مرحبا من أوبن شات", language: "ar", confirmed } },
    })
    yield* waitForTool(place.tools, "openchat_speech_speak_local")
    expect((yield* speak(true)).status).toBe("error")
    allow = true
    expect((yield* speak(false)).status).toBe("error")
    const result = yield* speak(true)
    expect(result.status).toBe("completed")
    expect(result.metadata?.openchatDownload).toMatchObject({ name: "openchat-speech.wav", mime: "audio/wav" })
    const stored = yield* place.blobs.read(BlobStore.ID.make(result.metadata?.openchatDownload.id))
    const data = Buffer.from(yield* Effect.promise(() => Bun.file(stored.path).arrayBuffer()))
    expect(data.toString("ascii", 0, 4)).toBe("RIFF")
    expect(data.toString("ascii", 8, 12)).toBe("WAVE")
    expect(data.length).toBeGreaterThan(44)
    expect(result.content).toEqual([expect.objectContaining({ type: "text", text: expect.stringContaining("Conversation files") })])
  }),
  30_000,
)
