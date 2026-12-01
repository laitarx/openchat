import { expect, test } from "bun:test"
import { skillManifest } from "./skill-author-data"
const draft = { name: "research-notes", description: 'Verify "primary" sources: safely', instructions: "# Steps\n\nRead supplied sources." }
test("exports a manually invoked skill with escaped frontmatter and reviewed instructions", () => {
  expect(skillManifest(draft)).toBe('---\nname: "research-notes"\ndescription: "Verify \\"primary\\" sources: safely"\ndisable-model-invocation: true\n---\n\n# Steps\n\nRead supplied sources.\n')
  for (const name of ["../escape", "a/b", "a\\b", "CON", "nul", "a: b", "Upper", "x".repeat(65)]) expect(skillManifest({ ...draft, name })).toBeUndefined()
  expect(skillManifest({ ...draft, description: "x\n---\nname: evil" })).toBeUndefined()
  expect(skillManifest({ ...draft, instructions: "" })).toBeUndefined()
})
