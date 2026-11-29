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
export type OutputFile = ToolFileInput & { name: string; key: string; blobID?: string; bytes?: number; preview: "image" | "audio" | "video" | undefined }

export function collectOutputFiles(sessionID: string, messages: readonly SessionMessageInfo[], revertID?: string): OutputFile[] {
  const cutoff = revertID ? messages.findIndex((message) => message.id === revertID) : messages.length
  if (cutoff < 0) return []
  const files: OutputFile[] = []
  for (let i = cutoff - 1; i >= 0 && files.length < 100; i--) {
    const message = messages[i]!
    if (message.type !== "assistant") continue
    for (const part of message.content) {
      if (part.type !== "tool" || part.state.status !== "completed") continue
      const download = part.state.metadata?.openchatDownload
      if (["openchat_documents_export_document", "documents_export_document"].includes(part.name) &&
          download && typeof download === "object" && !Array.isArray(download)) {
        const {id, name, mime, bytes} = download
        if (typeof id === "string" && /^blob_[0-9a-f]{12}[0-9A-Za-z]{14}$/.test(id) &&
            typeof name === "string" && /^[\p{L}\p{N}_][\p{L}\p{N}\p{M}_ .()-]{0,119}$/u.test(name) &&
            typeof mime === "string" && Object.hasOwn(extensions, mime) &&
            name.toLowerCase().endsWith("." + extensions[mime]) &&
            typeof bytes === "number" && Number.isInteger(bytes) && bytes >= 0 && bytes <= 10 * 1024 * 1024) {
          files.push({ sessionID, messageID: message.id, callID: part.id, index: -1, mime, name, preview: undefined, key: message.id + ":" + part.id + ":download", blobID: id, bytes })
        }
      }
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
