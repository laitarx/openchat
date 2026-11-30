import type { SessionMessageInfo } from "@opencode/client/promise"
import type { ServerApi } from "@/runtime/server/api"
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
export type OutputFile = ToolFileInput & { name: string; key: string; blobID?: string; bytes?: number; attachment?: boolean; preview: "image" | "audio" | "video" | undefined }

function safeFilename(name: string | null | undefined, mime: string) {
  const base = (name ?? "output").split(/[\\/]/).pop()!
    .replace(/[\u0000-\u001f\u007f<>:"|?*\u202a-\u202e\u2066-\u2069]/g, "_").replace(/\.[^.]*$/, "").trim().slice(0, 100)
  return (base || "output") + "." + extensions[mime]
}
function previewKind(mime: string): OutputFile["preview"] {
  const prefix = mime.split("/")[0]
  return prefix === "image" || prefix === "audio" || prefix === "video" ? prefix : undefined
}

export function collectOutputFiles(sessionID: string, messages: readonly SessionMessageInfo[], revertID?: string): OutputFile[] {
  const cutoff = revertID ? messages.findIndex((message) => message.id === revertID) : messages.length
  if (cutoff < 0) return []
  const files: OutputFile[] = []
  for (let i = cutoff - 1; i >= 0 && files.length < 100; i--) {
    const message = messages[i]!
    if (message.type === "user") {
      for (const [index, item] of (message.files ?? []).entries()) {
        if (files.length >= 100) break
        const mime = item.mime.split(";")[0]!.trim().toLowerCase()
        if (!Object.hasOwn(extensions, mime)) continue
        files.push({ sessionID, messageID: message.id, callID: "", index, mime,
          name: safeFilename(item.name, mime), preview: previewKind(mime), attachment: true, key: message.id + ":attachment:" + index })
      }
      continue
    }
    if (message.type !== "assistant") continue
    for (const part of message.content) {
      if (files.length >= 100) break
      if (part.type !== "tool" || part.state.status !== "completed") continue
      const download = part.state.metadata?.openchatDownload
      const mediaDownload = ["openchat_comfyui_comfy_download", "comfyui_comfy_download"].includes(part.name)
      const speechDownload = part.name === "openchat_speech_speak_local"
      if ((speechDownload || mediaDownload || ["openchat_documents_export_document", "documents_export_document"].includes(part.name)) &&
          download && typeof download === "object" && !Array.isArray(download)) {
        const {id, name, mime, bytes} = download
        if (typeof id === "string" && /^blob_[0-9a-f]{12}[0-9A-Za-z]{14}$/.test(id) &&
            typeof name === "string" && /^[\p{L}\p{N}_][\p{L}\p{N}\p{M}_ .()-]{0,119}$/u.test(name) &&
            typeof mime === "string" && Object.hasOwn(extensions, mime) &&
            (speechDownload ? mime === "audio/wav" : mediaDownload ? ["image/png", "image/jpeg", "image/webp", "image/gif", "video/mp4", "video/webm"].includes(mime) : !previewKind(mime)) &&
            name.toLowerCase().endsWith("." + extensions[mime]) &&
            typeof bytes === "number" && Number.isInteger(bytes) && bytes >= 0 && bytes <= 10 * 1024 * 1024) {
          files.push({ sessionID, messageID: message.id, callID: part.id, index: -1, mime, name, preview: (mediaDownload || speechDownload) ? previewKind(mime) : undefined, key: message.id + ":" + part.id + ":download", blobID: id, bytes })
        }
      }
      for (const [index, item] of (part.state.content ?? []).entries()) {
        if (files.length >= 100) break
        if (item.type !== "file") continue
        const mime = item.mime.split(";")[0]!.trim().toLowerCase()
        if (!Object.hasOwn(extensions, mime)) continue
        files.push({ sessionID, messageID: message.id, callID: part.id, index, mime, name: safeFilename(item.name, mime), preview: previewKind(mime), key: message.id + ":" + part.id + ":" + index })
      }
    }
  }
  return files
}

/** Read the conversation history only on request; bound pagination and retain the latest 100 files. */
export async function fetchOutputFiles(api: Pick<ServerApi, "session" | "message">, sessionID: string, signal: AbortSignal) {
  const options = () => ({ signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]) })
  const info = await api.session.get({ sessionID }, options())
  const revertID = info.revert?.messageID ?? undefined
  let files: OutputFile[] = []
  let cursor: string | undefined
  const seen = new Set<string>()
  let count = 0
  for (let pageNumber = 0; pageNumber < 40; pageNumber++) {
    if (signal.aborted) throw signal.reason
    const page = await api.message.list({ sessionID, limit: 100, ...(cursor ? { cursor } : { order: "asc" as const }) }, options())
    count += page.data.length
    if (count > 4000) throw new Error("History exceeds file library limit")
    const found = revertID !== undefined && page.data.some(message => message.id === revertID)
    files = [...collectOutputFiles(sessionID, page.data, found ? revertID : undefined), ...files]
    files = [...new Map(files.map(file => [file.key, file])).values()].slice(0, 100)
    if (found) return files
    cursor = page.cursor.next ?? undefined
    if (!cursor) {
      if (revertID) throw new Error("Reverted boundary not found")
      return files
    }
    if (seen.has(cursor)) throw new Error("Repeated history cursor")
    seen.add(cursor)
  }
  throw new Error("History exceeds file library limit")
}

export async function loadOutputAttachment(api: Pick<ServerApi, "session">, file: OutputFile, signal: AbortSignal) {
  if (!file.attachment || !Object.hasOwn(extensions, file.mime)) throw new Error("Not a supported attachment")
  const message = await api.session.message.get({ sessionID: file.sessionID, messageID: file.messageID }, {
    mediaRefs: false, signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
  })
  if (message.type !== "user" || message.id !== file.messageID) throw new Error("Attachment unavailable")
  const attachment = message.files?.[file.index]
  if (!attachment || attachment.mime.split(";")[0]!.trim().toLowerCase() !== file.mime ||
      safeFilename(attachment.name, file.mime) !== file.name || typeof attachment.data !== "string" ||
      attachment.data.length > Math.ceil(20 * 1024 * 1024 / 3) * 4) throw new Error("Attachment unavailable or too large")
  const bytes = Uint8Array.from(atob(attachment.data), char => char.charCodeAt(0))
  if (bytes.byteLength > 20 * 1024 * 1024) throw new Error("Attachment too large")
  return bytes
}
