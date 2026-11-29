import { describe, expect, test } from "bun:test"
import { encodeWav } from "./wav"

describe("OpenChat PCM audio", () => {
  test("writes PCM16 mono header and signed samples", () => {
    const result = encodeWav([new Float32Array([-1, 0, 1])], 16000)
    const view = new DataView(result)
    expect(new TextDecoder().decode(result.slice(0, 4))).toBe("RIFF")
    expect(new TextDecoder().decode(result.slice(8, 12))).toBe("WAVE")
    expect(view.getUint32(24, true)).toBe(16000)
    expect(view.getUint16(22, true)).toBe(1)
    expect(view.getUint32(40, true)).toBe(6)
    expect([view.getInt16(44, true), view.getInt16(46, true), view.getInt16(48, true)]).toEqual([-32768, 0, 32767])
  })
  test("downmixes stereo and rejects oversized or unsupported formats", () => {
    const result = encodeWav([new Float32Array([1]), new Float32Array([-1])], 8000)
    expect(new DataView(result).getInt16(44, true)).toBe(0)
    expect(() => encodeWav([], 16000)).toThrow()
    expect(() => encodeWav([new Float32Array(480001)], 8000)).toThrow()
    expect(() => encodeWav([new Float32Array(1)], 96000)).toThrow()
  })
})
