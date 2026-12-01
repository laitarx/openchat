import { describe, expect, test } from "bun:test"
import { openchatEnabled } from "./config"

describe("OpenChat interface", () => {
  test("enables the fork interface by default", () => {
    expect(openchatEnabled(undefined)).toBe(true)
    expect(openchatEnabled("1")).toBe(true)
    expect(openchatEnabled("unexpected")).toBe(true)
  })

  test("keeps upstream interface available explicitly", () => {
    expect(openchatEnabled("0")).toBe(false)
  })
})
