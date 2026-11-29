import type { Mcp } from "../mcp/index.js"

const MIME_BY_EXT: Readonly<Record<string, string>> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  txt: "text/plain", md: "text/markdown", csv: "text/csv", json: "application/json",
}
const MAX_BYTES = 10 * 1024 * 1024

/** Only the explicitly configured document export tool may use this convention. No path access. */
export function documentDownload(server: string, tool: string, content: readonly Mcp.ToolResultContent[]) {
  if (!["openchat_documents", "documents"].includes(server) || tool !== "export_document" || content.length !== 1) return
  const part = content[0]!
  if (part.type !== "media" || !part.uri?.startsWith("openchat-download://document/")) return
  let name: string
  try { name = decodeURIComponent(part.uri.slice("openchat-download://document/".length)) } catch { return }
  if (!/^[\p{L}\p{N}_][\p{L}\p{N}\p{M}_ .()-]{0,119}$/u.test(name)) return
  const extension = name.split(".").pop()?.toLowerCase() ?? ""
  if (!Object.hasOwn(MIME_BY_EXT, extension) || MIME_BY_EXT[extension] !== part.mimeType) return
  if (part.data.length > Math.ceil(MAX_BYTES / 3) * 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(part.data) || part.data.length % 4 !== 0) return
  const bytes = Buffer.from(part.data, "base64")
  if (bytes.length > MAX_BYTES || bytes.toString("base64") !== part.data) return
  return { name, mime: part.mimeType, bytes }
}
