import { describe, expect, test } from "bun:test"
import { barPosition, parseOpenChatChart } from "./chart-data"

describe("OpenChat chart data", () => {
  test("accepts finite signed values and Arabic labels", () => {
    const data = { title: "الإيرادات", unit: "SAR", data: [{ label: "أ", value: -5 }, { label: "ب", value: 15 }] }
    expect(parseOpenChatChart(JSON.stringify(data))).toEqual(data)
    expect(barPosition(-5, -5, 15)).toEqual({ left: 0, width: 25, zero: 25 })
    expect(barPosition(15, -5, 15)).toEqual({ left: 25, width: 75, zero: 25 })
  })

  test("rejects unsafe shapes, huge values, repeated labels and excessive series", () => {
    for (const data of [
      [{ label: "A", value: "NaN" }],
      [{ label: "A", value: 1e20 }],
      [{ label: "A", value: 1 }, { label: "A", value: 2 }],
      Array.from({ length: 31 }, (_, i) => ({ label: String(i), value: i })),
      [],
    ]) expect(parseOpenChatChart(JSON.stringify({ title: "Chart", data }))).toBeUndefined()
    expect(parseOpenChatChart("<script>alert(1)</script>")).toBeUndefined()
  })
})
