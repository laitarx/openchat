import { expect, test } from "bun:test"
import type { SessionMessageInfo } from "@opencode/client/promise"
import { formatTranscript } from "./transcript"

const messages: SessionMessageInfo[] = [
  { id: "msg_user", type: "user", text: "مرحبًا", time: { created: 1 } },
  { id: "msg_assistant", type: "assistant", agent: "build", model: { providerID: "local", id: "model" }, time: { created: 2, completed: 3 }, content: [{ type: "text", text: "أهلًا", time: { created: 2, completed: 3 } }] },
  { id: "msg_hidden", type: "user", text: "reverted text", time: { created: 4 } },
]
test("transcript preserves Arabic and excludes reverted messages", () => {
  const result = formatTranscript({ title: "اختبار", messages, revertID: "msg_hidden", ar: true })
  expect(result).toContain("--- المستخدم ---")
  expect(result).toContain("مرحبًا")
  expect(result).toContain("أهلًا")
  expect(result).not.toContain("reverted text")
  expect(() => formatTranscript({ title: "x", messages, revertID: "missing" })).toThrow()
})
