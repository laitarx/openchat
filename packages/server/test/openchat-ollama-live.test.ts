import { expect } from "bun:test"
import { Effect } from "effect"
import { tmpdirScoped } from "../../core/test/fixture/tmpdir"
import { it } from "../../core/test/lib/effect"
import { serveRoutes } from "./fixture/routes"
import type { SessionMessagesResponse, SessionInfo, ModelListOutput } from "@opencode/client/promise"

const port = Number(process.env.OPENCHAT_TEST_OLLAMA_PORT ?? "11434")
const model = "smollm2:135m"
const providerID = "openchat-ollama"
const enabled = process.env.OPENCHAT_TEST_OLLAMA === "1"

;(enabled ? it.live : it.live.skip)("OpenChat: actual local Ollama session runs through native provider and server API", () =>
  Effect.gen(function* () {
    if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("Invalid test port")
    const tmp = yield* tmpdirScoped("openchat-live-ollama-")
    const server = yield* serveRoutes({
      database: { path: ":memory:" },
      models: { fetch: false },
      fs: { filewatcher: false },
      config: {
        directory: tmp.path,
        project: false,
        content: JSON.stringify({
          providers: {
            [providerID]: {
              name: "OpenChat local Ollama",
              package: "@opencode/ai/providers/openai-compatible",
              settings: { baseURL: "http://127.0.0.1:" + port + "/v1", apiKey: "openchat-local" },
              models: {
                [model]: { name: "SmolLM2", type: "chat", capabilities: { input: ["text"], output: ["text"], tools: false }, limit: { context: 8192, output: 128 } },
              },
            },
          },
          agents: {
            "local-chat-test": {
              mode: "primary", description: "Local inference test only",
              system: "Answer in plain text, with one short sentence. Do not use tools.",
              model: providerID + "/" + model,
              permissions: [{ action: "*", resource: "*", effect: "deny" }],
            },
          },
        }),
      },
    })
    yield* server.pluginsLoaded(tmp.path)
    const request = <T>(route: string, body?: unknown) => Effect.promise(async () => {
      const url = new URL(route, "http://opencode.local")
      url.searchParams.set("location[directory]", tmp.path)
      const response = await server.fetch(url, body === undefined ? undefined : {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
      })
      const data = await response.json()
      expect(response.status, JSON.stringify(data)).toBe(200)
      return data as T
    })
    const listed = yield* request<ModelListOutput>("/api/model")
    expect(listed.data).toContainEqual(expect.objectContaining({ providerID, id: model }))
    const created = yield* request<{data: SessionInfo}>("/api/session", {
      title: "Local inference smoke",
      location: { directory: tmp.path },
      model: { providerID, id: model },
      agent: "local-chat-test",
      permissions: [{ action: "*", resource: "*", effect: "deny" }],
    })
    const sessionID = created.data.id
    const route = "/api/session/" + encodeURIComponent(sessionID)
    yield* request(route + "/prompt", { text: "Say hello in one short sentence.", delivery: "steer" })
    const deadline = Date.now() + 90_000
    let final: SessionInfo | undefined
    while (Date.now() < deadline) {
      const {data} = yield* request<{data: SessionInfo}>(route)
      if (data.outcome && data.time.idle) { final = data; break }
      yield* Effect.sleep("300 millis")
    }
    const history = yield* request<SessionMessagesResponse>(route + "/message?limit=30")
    expect(final?.outcome, JSON.stringify(history.data).slice(-2500)).toBe("succeeded")
    const replies = history.data.filter((message) => message.type === "assistant")
    expect(replies.length).toBeGreaterThan(0)
    const actual = replies.find((reply) => reply.model.providerID === providerID && reply.model.id === model && reply.time.completed && reply.time.firstToken)
    expect(actual).toBeDefined()
    const text = actual?.content.flatMap((part) => part.type === "text" ? [part.text] : []).join("") ?? ""
    expect(text.trim().length).toBeGreaterThan(0)
    expect(actual?.error).toBeUndefined()
  }), 120_000)
