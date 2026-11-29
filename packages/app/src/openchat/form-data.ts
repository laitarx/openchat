import { Option, Schema } from "effect"

const Field = Schema.Struct({
  id: Schema.String,
  label: Schema.String,
  type: Schema.Literals(["text", "number", "choice", "checkbox"]),
  required: Schema.optional(Schema.Boolean),
  options: Schema.optional(Schema.Array(Schema.String)),
})
const Form = Schema.Struct({ title: Schema.String, fields: Schema.Array(Field) })
const decode = Schema.decodeUnknownOption(Schema.fromJsonString(Form))
export type FormData = typeof Form.Type
export type FormValue = string | boolean

/** Untrusted model data, never executable markup or a submission URL. */
export function parseForm(source: string): FormData | undefined {
  if (source.length > 20_000) return
  const form = Option.getOrUndefined(decode(source))
  if (!form || !form.title.trim() || form.title.length > 150 || !form.fields.length || form.fields.length > 12) return
  const ids = new Set<string>()
  for (const field of form.fields) {
    if (!/^[a-zA-Z][a-zA-Z0-9_-]{0,39}$/.test(field.id) || ["constructor", "prototype"].includes(field.id) ||
        ids.has(field.id) || !field.label.trim() || field.label.length > 200) return
    ids.add(field.id)
    if (field.type === "choice") {
      if (!field.options || field.options.length < 2 || field.options.length > 12 ||
          field.options.some(option => !option.trim() || option.length > 200) ||
          new Set(field.options).size !== field.options.length) return
    } else if (field.options !== undefined) return
  }
  return form
}

export function initialFormValues(form: FormData): FormValue[] {
  return form.fields.map(field => field.type === "checkbox" ? false : "")
}

/** Only declared fields are serialized. Required checkboxes must be checked. */
export function formAnswers(form: FormData, values: readonly FormValue[]) {
  const entries: [string, string | number | boolean | null][] = []
  for (const [index, field] of form.fields.entries()) {
    const value = values[index]
    if (field.type === "checkbox") {
      if (typeof value !== "boolean" || (field.required && !value)) return
      entries.push([field.id, value])
      continue
    }
    if (typeof value !== "string" || value.length > 2000) return
    if (!value.trim()) {
      if (field.required) return
      entries.push([field.id, null])
      continue
    }
    if (field.type === "number") {
      const number = Number(value)
      if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim()) ||
          !Number.isFinite(number) || Math.abs(number) > 1e12) return
      entries.push([field.id, number])
      continue
    }
    if (field.type === "choice" && !field.options?.includes(value)) return
    entries.push([field.id, value])
  }
  return Object.fromEntries(entries)
}
