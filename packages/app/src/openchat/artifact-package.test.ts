import { expect, test } from "bun:test"
import { decodeArtifactPackage, encodeArtifactPackage, validArtifactPath } from "./artifact-package"
const project = { title: "مشروع", entry: "index.html", files: { "index.html": "<script>untrusted()</script>", "assets/style.css": "body{}" } }
test("multi-file packages round-trip without preserving server identity", () => {
  const raw = encodeArtifactPackage({ ...project })
  expect(raw).toBeDefined()
  expect(decodeArtifactPackage(raw!)).toEqual(project)
  expect(decodeArtifactPackage(JSON.stringify({ ...JSON.parse(raw!), id: "remote" }))).toEqual(project)
})
test("rejects unsafe paths, missing entry, invalid text and excessive files", () => {
  for (const name of ["../x.md", "/x.md", "C:/x.md", "__proto__", "a\\b.md"]) expect(validArtifactPath(name)).toBe(false)
  const decode = (files: unknown, entry = "index.html") => decodeArtifactPackage(JSON.stringify({ format: "openchat-artifact-v1", title: "x", entry, files }))
  expect(decode({ "../x.md": "bad" }, "../x.md")).toBeUndefined()
  expect(decode({ "other.md": "x" })).toBeUndefined()
  expect(decode({ "index.html": 123 })).toBeUndefined()
  expect(decode({ "index.html": "x".repeat(200001) })).toBeUndefined()
  expect(decode(Object.fromEntries(Array.from({ length: 31 }, (_, i) => [i + ".md", "x"])), "0.md")).toBeUndefined()
})
