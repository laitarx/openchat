import { Option, Schema } from "effect"

export const MAX_DRAFT = 30000
const Writing = Schema.Struct({
  title: Schema.String,
  text: Schema.String,
  format: Schema.Literals(["text", "markdown"]),
})
const decode = Schema.decodeUnknownOption(Schema.fromJsonString(Writing))
export type WritingData = typeof Writing.Type

/** Data only: the editor never executes or renders arbitrary HTML supplied by a model. */
export function parseWriting(source: string): WritingData | undefined {
  if (source.length > 100000) return
  const item = Option.getOrUndefined(decode(source))
  if (!item || !item.title.trim() || item.title.length > 150 || !item.text.trim() || item.text.length > MAX_DRAFT) return
  return item
}

export function writingFilename(format: WritingData["format"]) {
  return format === "markdown" ? "openchat-draft.md" : "openchat-draft.txt"
}
