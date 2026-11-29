import type { SessionMessageInfo } from "@opencode/client/promise"
import type { ToolFileInput } from "@/runtime/server/tool-file"

const extensions: Readonly<Record<string, string>> = {
  "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif",
  "audio/wav": "wav", "audio/mpeg": "mp3", "audio/ogg": "ogg",
  "video/mp4": "mp4", "video/webm": "webm",
  "application/pdf": "pdf", "text/plain": "txt", "text/markdown": "md", "text/csv": "csv",
  "application/json": "json", "application/zip": "zip",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
}
export type OutputFile = ToolFileInput & { name: string; key: string; preview: "image" | "audio" | "video" | undefined }

export function collectOutputFiles(sessionID: string, messages: readonly SessionMessageInfo[], revertID?: string): OutputFile[] {
  const cutoff = revertID ? messages.findIndex((message) => message.id === revertID) : messages.length
  if (cutoff < 0) return []
  const files: OutputFile[] = []
  for (let i = cutoff - 1; i >= 0 && files.length < 100; i--) {
    const message = messages[i]!
    if (message.type !== "assistant") continue
    for (const part of message.content) {
      if (part.type !== "tool" || part.state.status !== "completed") continue
      for (const [index, item] of (part.state.content ?? []).entries()) {
        if (files.length >= 100) break
        if (item.type !== "file") continue
        const mime = item.mime.split(";")[0]!.trim().toLowerCase()
        if (!Object.hasOwn(extensions, mime)) continue
        const ext = extensions[mime]!
        const base = (item.name ?? "output").split(/[\\/]/).pop()!
          .replace(/[\u0000-\u001f\u007f<>:"|?*\u202a-\u202e\u2066-\u2069]/g, "_").replace(/\.[^.]*$/, "").trim().slice(0, 100)
        const name = (base || "output") + "." + ext
        const prefix = mime.split("/")[0]
        const preview = prefix === "image" || prefix === "audio" || prefix === "video" ? prefix : undefined
        files.push({ sessionID, messageID: message.id, callID: part.id, index, mime, name, preview, key: message.id + ":" + part.id + ":" + index })
      }
    }
  }
  return files
}
