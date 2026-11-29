import { MAX_NOTE_LENGTH } from "./context"

/** Explicit memory requests only, no automatic extraction of unrelated chat content. */
export function memoryCandidate(text: string | undefined): string | undefined {
  if (!text || text.length > 1000 || /[\r\n]/.test(text.trim())) return
  const match = text.trim().match(/^(?:remember(?:\s+that|\s+this)?\s*[:：]|remember\s+that\s+|تذك[ّ]?ر\s+(?:أنني|انني|أني|اني|أن|ان)(?:\s+)|تذك[ّ]?ر\s*[:：]|احفظ\s+في\s+الذاكرة\s*[:：])\s*(.+)$/iu)
  const value = match?.[1]?.trim()
  if (!value || value.length > 500 || /(?:password|api[\s_-]*key|secret|token|كلمة\s+المرور|مفتاح\s+api|رمز\s+التحقق)/iu.test(value)) return
  return value
}

export function appendCandidate(note: string, candidate: string): string | undefined {
  const entry = candidate.trim()
  if (!entry || note.split(/\n\s*\n/).some((part) => part.trim() === entry)) return
  const next = [note.trim(), entry].filter(Boolean).join("\n\n")
  return next.length <= MAX_NOTE_LENGTH ? next : undefined
}
