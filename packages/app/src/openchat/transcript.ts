import type { SessionMessageInfo } from "@opencode/client/promise"
import type { ServerApi } from "@/runtime/server/api"
import type { Platform } from "@/runtime/platform/platform"

const MAX_MESSAGES = 4000
const MAX_CHARS = 2_000_000

/** Export only visible conversation text: omit reasoning, tools, system instructions and attachment bytes. */
export function formatTranscript(input: { title: string; messages: readonly SessionMessageInfo[]; revertID?: string; ar?: boolean }) {
  const cutoff = input.revertID ? input.messages.findIndex((message) => message.id === input.revertID) : input.messages.length
  if (cutoff < 0) throw new Error("Reverted boundary not available")
  const chunks = [input.title.replace(/[\r\n]/g, " ").slice(0, 300)]
  let size = chunks[0]!.length
  for (let i = 0; i < cutoff; i++) {
    const message = input.messages[i]!
    const text = message.type === "user" ? message.text : message.type === "assistant" && message.time.completed
      ? message.content.flatMap(part => part.type === "text" ? [part.text] : []).join("\n\n")
      : ""
    if (!text?.trim()) continue
    const label = message.type === "user" ? (input.ar ? "المستخدم" : "User") : (input.ar ? "المساعد" : "Assistant")
    const chunk = "\n\n--- " + label + " ---\n\n" + text
    size += chunk.length
    if (size > MAX_CHARS) throw new Error("Transcript exceeds export limit")
    chunks.push(chunk)
  }
  return chunks.join("") + "\n"
}

export async function fetchTranscript(api: Pick<ServerApi, "session" | "message">, sessionID: string, signal: AbortSignal, ar = false) {
  const options = () => ({ mediaRefs: true as const, signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]) })
  const info = await api.session.get({ sessionID }, { signal: options().signal })
  const messages: SessionMessageInfo[] = []
  const seen = new Set<string>()
  let cursor: string | undefined
  do {
    if (signal.aborted) throw signal.reason
    const page = await api.message.list({ sessionID, limit: 100, ...(cursor ? { cursor } : { order: "asc" as const }) }, options())
    messages.push(...page.data)
    if (messages.length > MAX_MESSAGES) throw new Error("Transcript exceeds message limit")
    cursor = page.cursor.next ?? undefined
    if (cursor && seen.has(cursor)) throw new Error("Repeated history cursor")
    if (cursor) seen.add(cursor)
    if (seen.size >= 40 && cursor) throw new Error("Transcript exceeds page limit")
  } while (cursor)
  return formatTranscript({ title: info.title || "OpenChat", messages, revertID: info.revert?.messageID, ar })
}

export async function saveTranscript(platform: Pick<Platform, "saveFile">, content: string) {
  const filename = "openchat-conversation.txt"
  if (platform.saveFile) return platform.saveFile({ defaultPath: filename }, content)
  const url = URL.createObjectURL(new Blob([content], { type: "text/plain;charset=utf-8" }))
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return true
}
