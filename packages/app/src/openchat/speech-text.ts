import type { SessionMessageInfo } from "@opencode/client/promise"

/** Read only visible assistant text; never tool arguments, reasoning or a reverted reply. */
export function latestSpeechText(messages: readonly SessionMessageInfo[], revertID?: string) {
  const cutoff = revertID ? messages.findIndex((message) => message.id === revertID) : messages.length
  if (cutoff < 0) return ""
  const parts: string[] = []
  for (let i = cutoff - 1; i >= 0; i--) {
    const message = messages[i]!
    if (message.type === "user") break
    if (message.type !== "assistant") continue
    // Avoid reading an unfinished partial response.
    if (!message.time.completed) return ""
    const text = message.content.flatMap((part) => part.type === "text" ? [part.text] : []).join("\n")
    if (text.trim()) parts.unshift(text)
  }
  return parts.join("\n\n")
    .replace(/(?:^|\n)\s*(?:~~~|```)[\s\S]*?(?:~~~|```)/g, "\n")
    .replace(/\[([^\]]+)\]\(https?:\/\/[^)]+\)/g, "$1")
    .trim()
    .slice(0, 12000)
}

export function speechLanguage(text: string, locale: string) {
  return /\p{Script=Arabic}/u.test(text) ? "ar" : locale.startsWith("ar") ? "en" : locale
}
