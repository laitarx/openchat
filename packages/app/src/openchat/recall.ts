import { createEffect, createMemo, createSignal } from "solid-js"
import type { Prompt } from "@/composer/state"
import { insertNote } from "./context"
import { relevantMemory } from "./memory-relevance"
import { usePersonalMemoryNote } from "./memory-store"

export function recallPreview(note: string, query: string, enabled: boolean): string[] {
  if (!enabled || !query.trim() || query.trimStart().startsWith("/")) return []
  return relevantMemory(note, query).map((entry) => entry.text)
}

export function recallFingerprint(scope: string, query: string, entries: readonly string[]): string {
  return JSON.stringify([scope, query, entries])
}

/** An approval is exact and one-shot: changing the draft, note, or destination invalidates it. */
export function useOpenChatRecall(input: { text: () => string; scope: () => string; allowed: () => boolean }) {
  const [note, , , ready] = usePersonalMemoryNote()
  const [approved, setApproved] = createSignal<string>()
  const entries = createMemo(() => ready() && input.allowed() ? recallPreview(note.text, input.text(), note.suggest) : [])
  const signature = () => recallFingerprint(input.scope(), input.text(), entries())
  const selected = () => entries().length > 0 && approved() === signature()
  createEffect(() => {
    const approval = approved()
    if (approval && approval !== signature()) setApproved(undefined)
  })

  return {
    entries,
    selected,
    select(value: boolean) {
      setApproved(value && entries().length ? signature() : undefined)
    },
    consume(prompt: Prompt, label: string): Prompt | undefined {
      const include = selected()
      setApproved(undefined)
      if (!include) return
      return insertNote(prompt, entries().join("\n\n"), label)
    },
  }
}
