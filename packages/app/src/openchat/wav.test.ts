import { describe, expect, test } from "bun:test"
import { encodeWav, recordedSignal } from "./wav"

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

test("recording signal metrics distinguish silence, quiet and clipping without speech inference", () => {
  const signal = (samples: number[]) => recordedSignal(encodeWav([new Float32Array(samples)], 16000))
  const silent = signal([0, 0, 0, 0])
  expect(silent.silent).toBe(true)
  expect(silent.peakDb).toBe(-120)
  expect(signal([0.001, -0.001, 0.001, -0.001]).quiet).toBe(true)
  const healthy = signal([0.2, -0.2, 0.2, -0.2])
  expect(healthy.quiet).toBe(false)
  expect(healthy.clipped).toBe(false)
  expect(healthy.rmsDb).toBeCloseTo(-14, 0)
  expect(signal([1, -1, 1, -1]).clipped).toBe(true)
})
