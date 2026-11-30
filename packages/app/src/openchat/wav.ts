/** Encode a single PCM16 WAV channel. Bounded to 60 seconds at supported sample rates. */
export function encodeWav(channels: readonly Float32Array[], rate: number) {
  if (!Number.isInteger(rate) || rate < 8000 || rate > 48000 || !channels.length || channels.length > 2)
    throw new Error("Unsupported audio format")
  const frames = channels[0]!.length
  if (!frames || frames > rate * 60 || channels.some((channel) => channel.length !== frames))
    throw new Error("Unsupported audio duration")
  const buffer = new ArrayBuffer(44 + frames * 2)
  const view = new DataView(buffer)
  const string = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i))
  }
  string(0, "RIFF")
  view.setUint32(4, buffer.byteLength - 8, true)
  string(8, "WAVE")
  string(12, "fmt ")
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  string(36, "data")
  view.setUint32(40, frames * 2, true)
  for (let i = 0; i < frames; i++) {
    const mixed = channels.reduce((sum, channel) => sum + channel[i]!, 0) / channels.length
    const value = Number.isFinite(mixed) ? Math.max(-1, Math.min(1, mixed)) : 0
    view.setInt16(44 + i * 2, Math.round(value < 0 ? value * 32768 : value * 32767), true)
  }
  return buffer
}


/** Inspect the exact mono PCM16 WAV created by encodeWav; no upload or speech inference. */
export function recordedSignal(buffer: ArrayBuffer) {
  const view = new DataView(buffer)
  const frames = (buffer.byteLength - 44) / 2
  if (!Number.isInteger(frames) || frames <= 0) throw new Error("Empty recording")
  const rate = view.getUint32(24, true)
  const window = Math.max(1, Math.floor(rate / 50))
  let peak = 0
  let energy = 0
  let clipped = 0
  let blockEnergy = 0
  let blockFrames = 0
  let active = 0
  let blocks = 0
  for (let i = 0; i < frames; i++) {
    const value = view.getInt16(44 + i * 2, true) / 32768
    const power = value * value
    peak = Math.max(peak, Math.abs(value))
    energy += power
    blockEnergy += power
    blockFrames++
    if (Math.abs(value) >= 32700 / 32768) clipped++
    if (blockFrames === window || i === frames - 1) {
      blocks++
      if (blockEnergy / blockFrames >= 0.0001) active++
      blockFrames = 0
      blockEnergy = 0
    }
  }
  const rms = Math.sqrt(energy / frames)
  const db = (value: number) => Math.round(200 * Math.log10(Math.max(value, 0.000001))) / 10
  return {
    duration: frames / rate,
    peakDb: db(peak),
    rmsDb: db(rms),
    silent: peak === 0,
    quiet: rms < 0.01 || active / blocks < 0.05,
    clipped: clipped / frames >= 0.01,
  }
}
