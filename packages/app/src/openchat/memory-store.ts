import { Schema } from "effect"
import { Persist, persisted } from "@/runtime/persistence/storage"
import { Persistence } from "@/runtime/persistence/schema"

const Note = Persistence.struct({ text: Schema.String, suggest: Schema.Boolean })

/** The personal note is deliberately shared on this client; project notes remain server/workspace scoped. */
export function useSavedMemoryNote(target: ReturnType<typeof Persist.global>) {
  return persisted({ ...target, sync: true, syncAcrossViews: true }, Note, { text: "", suggest: false })
}

export function usePersonalMemoryNote() {
  return useSavedMemoryNote(Persist.global("openchat.personal-note.v1"))
}
