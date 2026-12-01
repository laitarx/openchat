const format = "openchat-prompts-encrypted-v1"
const iterations = 600000
export const MAX_PROMPT_BACKUP = 2_100_000

function base64(bytes: Uint8Array) {
  const pieces = []
  for (let i = 0; i < bytes.length; i += 8192) pieces.push(String.fromCharCode(...bytes.subarray(i, i + 8192)))
  return btoa(pieces.join(""))
}

function bytes(value: string) {
  return Uint8Array.from(atob(value), character => character.charCodeAt(0))
}

export function supportsEncryptedBackup() {
  return globalThis.isSecureContext && !!globalThis.crypto?.subtle
}

async function derive(password: string, salt: Uint8Array<ArrayBuffer>) {
  if (!supportsEncryptedBackup() || password.length < 12 || password.length > 256) throw Error("Invalid key")
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"])
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations }, material,
    { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"],
  )
}

export async function encryptPromptBackup(raw: string, password: string) {
  const payload = new TextEncoder().encode(raw)
  if (raw.length > 500000 || payload.length > 1500000) throw Error("Backup exceeds the limit")
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await derive(password, salt)
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(format) }, key, payload)
  return JSON.stringify({ format, salt: base64(salt), iv: base64(iv), ciphertext: base64(new Uint8Array(ciphertext)) })
}

export async function decryptPromptBackup(raw: string, password: string) {
  if (raw.length > MAX_PROMPT_BACKUP) throw Error("Backup exceeds the limit")
  const envelope = JSON.parse(raw)
  if (envelope?.format !== format || typeof envelope.salt !== "string" || envelope.salt.length !== 24 ||
    typeof envelope.iv !== "string" || envelope.iv.length !== 16 ||
    typeof envelope.ciphertext !== "string" || envelope.ciphertext.length > 2000032) throw Error("Invalid backup")
  const salt = bytes(envelope.salt), iv = bytes(envelope.iv), ciphertext = bytes(envelope.ciphertext)
  if (salt.length !== 16 || iv.length !== 12 || ciphertext.length <= 16 || ciphertext.length > 1500016) throw Error("Invalid backup")
  const key = await derive(password, salt)
  const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(format) }, key, ciphertext)
  return new TextDecoder("utf-8", { fatal: true }).decode(plaintext)
}
