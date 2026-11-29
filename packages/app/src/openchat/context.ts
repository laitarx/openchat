import { appendPrompt, clonePrompt, promptLength } from "@/composer/prompt-parts"
import type { Prompt } from "@/composer/state"

export const MAX_NOTE_LENGTH = 4000

/** Explicitly insert a note into the visible draft; never silently attach it to a provider request. */
export function insertNote(prompt: Prompt, note: string, label: string): Prompt {
  const text = note.trim().slice(0, MAX_NOTE_LENGTH)
  if (!text) return clonePrompt(prompt)
  const content = label + "\n" + text
  const part: Prompt = [{ type: "text", content, start: 0, end: content.length }]
  if (promptLength(prompt) === 0) return [...clonePrompt(prompt).filter((item) => item.type !== "text"), ...part]
  return appendPrompt(prompt, part)
}
