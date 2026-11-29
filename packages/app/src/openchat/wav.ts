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
