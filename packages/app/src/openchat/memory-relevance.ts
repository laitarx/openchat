const ignored = new Set(["about", "what", "when", "where", "which", "with", "from", "that", "this", "please", "help", "need", "want", "would", "could", "should", "have", "there", "their", "your", "the", "and", "for", "كيف", "ماذا", "اريد", "التي", "الذي", "هذه", "هذا", "عندي", "ممكن", "ارغب", "فضلا", "عليك", "عشان", "محتاج"])
function tokens(text: string) {
  return new Set((text.normalize("NFKC").toLowerCase()
    .replace(/[\u0640\u064b-\u065f\u0670]/g, "")
    .replace(/[أإآ]/g, "ا")
    .match(/[\p{L}\p{N}]+/gu) ?? [])
    .filter((word) => word.length >= 3 && !ignored.has(word)).slice(0, 120))
}
/** Local lexical suggestions only. Never modify a draft or transmit memory here. */
export function relevantMemory(note: string, query: string) {
  const words = tokens(query.slice(0, 8000))
  if (!words.size) return []
  return [...new Set(note.slice(0, 4000).split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean))]
    .filter((part) => !query.includes(part))
    .map((part) => ({ text: part, score: [...tokens(part)].filter((word) => words.has(word)).length }))
    .filter((item) => item.score > 0).sort((a, b) => b.score - a.score).slice(0, 3)
}
