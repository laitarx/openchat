import { Option, Schema } from "effect"
import { MAX_NOTE_LENGTH } from "./context"

const NoteBackup = Schema.Struct({
  format: Schema.Literal("openchat-note-v1"),
  kind: Schema.Literals(["personal", "project"]),
  text: Schema.String,
})
type Kind = "personal" | "project"
const decode = Schema.decodeUnknownOption(Schema.fromJsonString(NoteBackup))
export function encodeNoteBackup(kind: Kind, text: string) {
  return JSON.stringify({ format: "openchat-note-v1", kind, text: text.slice(0, MAX_NOTE_LENGTH) }, null, 2)
}
export function parseNoteBackup(source: string, kind: Kind) {
  if (source.length > 30000) return
  const note = Option.getOrUndefined(decode(source))
  if (!note || note.kind !== kind || note.text.length > MAX_NOTE_LENGTH) return
  return note.text
}
