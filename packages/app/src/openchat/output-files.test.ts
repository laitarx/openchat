import { expect, test } from "bun:test"
import type { SessionMessageInfo, SessionInfo } from "@opencode/client/promise"
import type { ServerApi } from "@/runtime/server/api"
import { collectOutputFiles, fetchOutputFiles, loadOutputAttachment } from "./output-files"

const user = (id: string, name = "input.txt"): SessionMessageInfo => ({
  id, type: "user", time: { created: 1 }, text: "file",
  files: [{ name, mime: "text/plain", data: "aGVsbG8=", source: { type: "inline" } }],
})
test("file collection excludes reverted turns, bounds count and sanitizes names", () => {
  const first = user("msg_1", "../report.txt")
  expect(collectOutputFiles("ses_1", [first, user("msg_2")], "msg_2").map(file => file.name)).toEqual(["report.txt"])
  expect(collectOutputFiles("ses_1", [first], "msg_missing")).toEqual([])
  expect(collectOutputFiles("ses_1", Array.from({length: 120}, (_, i) => user("msg_" + i))).length).toBe(100)
})
test("history reads pages, excludes reverted attachments and refuses a repeated cursor", async () => {
  const info = { id: "ses_1", revert: { messageID: "msg_3" } } as SessionInfo
  const api = {
    session: { get: async () => info },
    message: { list: async (input: {cursor?: string}) => input.cursor
      ? {data: [user("msg_2", "recent.txt"), user("msg_3"), user("msg_4")], cursor: {}}
      : {data: [user("msg_1", "old.txt")], cursor: {next: "p2"}} },
  } as unknown as Pick<ServerApi, "session" | "message">
  expect((await fetchOutputFiles(api, "ses_1", new AbortController().signal)).map(file => file.name)).toEqual(["recent.txt", "old.txt"])
  const repeated = {
    ...api,
    message: {list: async () => ({data: [], cursor: {next: "p2"}})},
  } as unknown as Pick<ServerApi, "session" | "message">
  await expect(fetchOutputFiles(repeated, "ses_1", new AbortController().signal)).rejects.toThrow("Repeated history cursor")
})
test("attachment download uses the exact stored message and rejects a different file", async () => {
  const message = user("msg_1")
  const api = {session: {message: {get: async () => message}}} as unknown as Pick<ServerApi, "session">
  const file = collectOutputFiles("ses_1", [message])[0]!
  expect(new TextDecoder().decode(await loadOutputAttachment(api, file, new AbortController().signal))).toBe("hello")
  await expect(loadOutputAttachment(api, {...file, name: "different.txt"}, new AbortController().signal)).rejects.toThrow()
})

test("speech download metadata previews only WAV from the explicit speech tool", () => {
  const message = (name: string, mime: string, filename: string) => ({
    id: "msg_audio", type: "assistant", content: [{
      type: "tool", id: "call_audio", name, state: { status: "completed", metadata: {
        openchatDownload: { id: "blob_0123456789abABCDEFGHIJKLMN", name: filename, mime, bytes: 512 },
      } },
    }],
  }) as unknown as SessionMessageInfo
  const files = collectOutputFiles("ses_1", [message("openchat_speech_speak_local", "audio/wav", "openchat-speech.wav")])
  expect(files).toHaveLength(1)
  expect(files[0]).toMatchObject({ name: "openchat-speech.wav", mime: "audio/wav", preview: "audio", bytes: 512 })
  expect(collectOutputFiles("ses_1", [message("openchat_speech_speak_local", "image/png", "bad.png")])).toEqual([])
  expect(collectOutputFiles("ses_1", [message("untrusted_speak_local", "audio/wav", "openchat-speech.wav")])).toEqual([])
})
