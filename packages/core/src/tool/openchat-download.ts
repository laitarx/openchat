import type { Mcp } from "../mcp/index.js"

const MIME_BY_EXT: Readonly<Record<string, string>> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  txt: "text/plain", md: "text/markdown", csv: "text/csv", json: "application/json",
}
const MEDIA_MIME_BY_EXT: Readonly<Record<string, string>> = {
  png: "image/png", jpg: "image/jpeg", webp: "image/webp", gif: "image/gif",
  mp4: "video/mp4", webm: "video/webm",
}
const MAX_BYTES = 10 * 1024 * 1024

/** Explicitly configured export tools only. No filesystem access or arbitrary resource URLs. */
export function downloadKind(server: string, tool: string) {
  if (["openchat_documents", "documents"].includes(server) && tool === "export_document") return "document"
  if (["openchat_comfyui", "comfyui"].includes(server) && (tool === "comfy_download" || tool === "comfy_convert_image")) return "media"
  if (server === "openchat_speech" && tool === "speak_local") return "media"
}

export function openchatDownload(server: string, tool: string, content: readonly Mcp.ToolResultContent[]) {
  const kind = downloadKind(server, tool)
  if (!kind || content.length !== 1) return
  const part = content[0]!
  const prefix = "openchat-download://" + kind + "/"
  if (part.type !== "media" || !part.uri?.startsWith(prefix)) return
  let name: string
  try { name = decodeURIComponent(part.uri.slice(prefix.length)) } catch { return }
  if (!/^[\p{L}\p{N}_][\p{L}\p{N}\p{M}_ .()-]{0,119}$/u.test(name)) return
  const extension = name.split(".").pop()?.toLowerCase() ?? ""
  const allowed: Readonly<Record<string, string>> = server === "openchat_speech" ? { wav: "audio/wav" } : kind === "media" ? MEDIA_MIME_BY_EXT : MIME_BY_EXT
  if (!Object.hasOwn(allowed, extension) || allowed[extension] !== part.mimeType) return
  if (part.data.length > Math.ceil(MAX_BYTES / 3) * 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(part.data) || part.data.length % 4 !== 0) return
  const bytes = Buffer.from(part.data, "base64")
  if (bytes.length > MAX_BYTES || bytes.toString("base64") !== part.data) return
  if (kind === "media" && !bytes.length) return
  if (server === "openchat_speech" && (bytes.length < 44 || bytes.toString("ascii", 0, 4) !== "RIFF" || bytes.toString("ascii", 8, 12) !== "WAVE")) return
  return { name, mime: part.mimeType, bytes, kind }
}
