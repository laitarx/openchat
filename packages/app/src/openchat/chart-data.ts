import { Schema, Option } from "effect"

const Chart = Schema.Struct({
  title: Schema.String,
  unit: Schema.optional(Schema.String),
  data: Schema.Array(Schema.Struct({ label: Schema.String, value: Schema.Finite })),
})
const decode = Schema.decodeUnknownOption(Schema.fromJsonString(Chart))

/** Only a bounded declarative data format; never HTML, script, URLs, or executable code. */
export function parseOpenChatChart(source: string) {
  if (source.length > 16000) return
  const value = Option.getOrUndefined(decode(source))
  if (!value || !value.title.trim() || value.title.length > 150 || (value.unit?.length ?? 0) > 32) return
  if (!value.data.length || value.data.length > 30) return
  if (value.data.some((item) => !item.label.trim() || item.label.length > 120 || Math.abs(item.value) > 1e15)) return
  if (new Set(value.data.map((item) => item.label)).size !== value.data.length) return
  return value
}

export type OpenChatChartData = NonNullable<ReturnType<typeof parseOpenChatChart>>

export function barPosition(value: number, min: number, max: number) {
  const range = max - min || 1
  return {
    left: 100 * (Math.min(0, value) - min) / range,
    width: 100 * Math.abs(value) / range,
    zero: -100 * min / range,
  }
}
