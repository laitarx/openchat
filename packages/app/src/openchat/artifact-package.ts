export type ArtifactPackage = { title: string; entry: string; files: Record<string, string> }
export const MAX_ARTIFACT_PACKAGE = 1_000_000
export function validArtifactPath(name: string) {
  return name.length <= 150 && /^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*\.[a-zA-Z0-9]+$/.test(name)
}
export function decodeArtifactPackage(raw: string): ArtifactPackage | undefined {
  if (raw.length > MAX_ARTIFACT_PACKAGE || new TextEncoder().encode(raw).length > MAX_ARTIFACT_PACKAGE) return
  try {
    const p = JSON.parse(raw)
    if (!p || p.format !== "openchat-artifact-v1" || typeof p.title !== "string" || !p.title.trim() || p.title.length > 120 ||
      typeof p.entry !== "string" || !p.files || typeof p.files !== "object" || Array.isArray(p.files)) return
    const entries = Object.entries(p.files)
    if (!entries.length || entries.length > 30 || !Object.hasOwn(p.files, p.entry)) return
    if (entries.some(([name, content]) => !validArtifactPath(name) || typeof content !== "string" || content.length > 200000)) return
    // Only text files; never preserve remote IDs, revisions, permissions or executable state.
    return { title: p.title.trim(), entry: p.entry, files: Object.fromEntries(entries) as Record<string, string> }
  } catch { return }
}
export function encodeArtifactPackage(value: ArtifactPackage): string | undefined {
  const raw = JSON.stringify({ format: "openchat-artifact-v1", title: value.title, entry: value.entry, files: value.files }, null, 2)
  return decodeArtifactPackage(raw) ? raw : undefined
}
