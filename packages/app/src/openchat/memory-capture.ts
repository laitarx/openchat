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

/** A note remains plain text; blank lines delimit individually reviewable entries. */
export function memoryEntries(note: string): string[] {
  return [...new Set(note.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean))]
}

export function removeMemoryEntry(note: string, entry: string): string {
  return note.split(/\n\s*\n/).map((part) => part.trim()).filter((part) => part && part !== entry).join("\n\n")
}

/** Refresh a clean draft; never overwrite an unsaved edit on a broadcast update. */
export function reconcileNoteDraft(draft: { text: string; base: string }, saved: string) {
  if (saved === draft.base) return draft
  if (draft.text === draft.base || draft.text === saved) return { text: saved, base: saved }
  return draft
}


/** Import user-reviewed plain text only, with exact paragraph deduplication and no silent truncation. */
export function mergeImportedMemory(note: string, imported: string): string | undefined {
  if (!imported.trim() || imported.length > MAX_NOTE_LENGTH || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(imported)) return
  const next = [...new Set([...memoryEntries(note), ...memoryEntries(imported.replace(/\r\n?/g, "\n"))])].join("\n\n")
  return next.length <= MAX_NOTE_LENGTH ? next : undefined
}
