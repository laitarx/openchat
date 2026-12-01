export const MAX_SKILL_INSTRUCTIONS = 16000
export type SkillDraft = { name: string; description: string; instructions: string }

/** A JSON-quoted scalar is valid YAML. No raw frontmatter, executable attachments or arbitrary paths. */
export function skillManifest(draft: SkillDraft) {
  const name = draft.name.trim()
  const description = draft.description.trim()
  const instructions = draft.instructions.trim()
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) || name.length > 64 ||
      /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name) ||
      !description || description.length > 500 || /[\r\n\u0000-\u001f]/u.test(description) ||
      !instructions || instructions.length > MAX_SKILL_INSTRUCTIONS ||
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(instructions)) return
  return [
    "---",
    "name: " + JSON.stringify(name),
    "description: " + JSON.stringify(description),
    "disable-model-invocation: true",
    "---",
    "",
    instructions.replace(/\r\n?/g, "\n"),
    "",
  ].join("\n")
}
