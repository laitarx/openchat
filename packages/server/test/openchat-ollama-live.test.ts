import { expect } from "bun:test"
import path from "node:path"
import fs from "node:fs/promises"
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

;(enabled ? it.live : it.live.skip)("OpenChat: actual local conversation survives server reopen, fork, edit, archive, search and delete", () =>
  Effect.gen(function* () {
    const tmp = yield* tmpdirScoped("openchat-live-history-")
    const project = path.join(tmp.path, "project")
    const other = path.join(tmp.path, "other")
    yield* Effect.promise(() => Promise.all([fs.mkdir(project), fs.mkdir(other)]))
    const options = {
      database: { path: path.join(tmp.path, "history.db") },
      models: { fetch: false },
      fs: { filewatcher: false },
      config: {
        directory: tmp.path, project: false,
        content: JSON.stringify({
          providers: {
            [providerID]: {
              name: "OpenChat local Ollama", package: "@opencode/ai/providers/openai-compatible",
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
    }
    const bind = (server: {fetch: (input: URL, init?: RequestInit) => Promise<Response>}) =>
      <T>(route: string, method = "GET", body?: unknown, status = 200, directory = project) =>
        Effect.promise(async () => {
          const url = new URL(route, "http://opencode.local")
          url.searchParams.set("location[directory]", directory)
          const response = await server.fetch(url, {
            method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body),
          })
          const raw = await response.text()
          expect(response.status, raw.slice(0, 1000)).toBe(status)
          return (raw ? JSON.parse(raw) : undefined) as T
        })
    const create = {
      title: "OpenChat history fixture", location: { directory: project }, model: { providerID, id: model },
      agent: "local-chat-test", permissions: [{ action: "*", resource: "*", effect: "deny" }],
    }
    const original = "Say hello in one short sentence.\n\nRelevant personal memory (user approved)\nThe preferred example language is Python."
    const first = yield* Effect.scoped(Effect.gen(function* () {
      const server = yield* serveRoutes(options)
      yield* server.pluginsLoaded(project)
      const request = bind(server)
      const { data: session } = yield* request<{data: SessionInfo}>("/api/session", "POST", create)
      const route = "/api/session/" + encodeURIComponent(session.id)
      yield* request(route + "/prompt", "POST", { text: original, delivery: "steer" })
      const deadline = Date.now() + 90_000
      while (Date.now() < deadline) {
        const { data } = yield* request<{data: SessionInfo}>(route)
        if (data.outcome && data.time.idle) {
          expect(data.outcome).toBe("succeeded")
          const history = yield* request<SessionMessagesResponse>(route + "/message?limit=30")
          const user = history.data.find(message => message.type === "user" && message.text === original)
          const assistant = history.data.find(message => message.type === "assistant" && message.time.completed &&
            message.time.firstToken && message.content.some(part => part.type === "text" && part.text.trim()))
          expect(user).toBeDefined()
          expect(assistant).toBeDefined()
          return { session, userID: user!.id, assistantID: assistant!.id }
        }
        yield* Effect.sleep("300 millis")
      }
      throw new Error("Local history fixture did not finish")
    }))
    // Closing the first scoped server and opening a second one exercises real on-disk history.
    yield* Effect.scoped(Effect.gen(function* () {
      const server = yield* serveRoutes(options)
      yield* server.pluginsLoaded(project)
      const request = bind(server)
      const route = "/api/session/" + encodeURIComponent(first.session.id)
      const saved = yield* request<SessionMessagesResponse>(route + "/message?limit=30")
      expect(saved.data).toContainEqual(expect.objectContaining({ id: first.userID, text: original }))
      expect(saved.data).toContainEqual(expect.objectContaining({ id: first.assistantID, type: "assistant" }))
      const fork = (yield* request<{data: SessionInfo}>(route + "/fork", "POST", {})).data
      const forkRoute = "/api/session/" + encodeURIComponent(fork.id)
      expect(fork.id).not.toBe(first.session.id)
      const forkHistory = yield* request<SessionMessagesResponse>(forkRoute + "/message?limit=30")
      expect(forkHistory.data).toContainEqual(expect.objectContaining({ text: original, type: "user" }))
      yield* request(forkRoute, "PATCH", { title: "OpenChat fork fixture" }, 204)
      yield* request(route, "PATCH", { archived: true }, 204)
      const search = "?search=" + encodeURIComponent("OpenChat history fixture") + "&archived=true&directory=" + encodeURIComponent(project)
      const listed = yield* request<{data: SessionInfo[]}>("/api/session" + search)
      expect(listed.data.map(item => item.id)).toContain(first.session.id)
      yield* request(route, "PATCH", { archived: false }, 204)
      const outside = yield* request<{data: SessionInfo[]}>("/api/session?directory=" + encodeURIComponent(other), "GET", undefined, 200, other)
      expect(outside.data.map(item => item.id)).not.toContain(first.session.id)
      // Regenerate the fork by replacing the original user turn through the real revert API.
      const forkUser = forkHistory.data.find(message => message.type === "user" && message.text === original)!
      yield* request(forkRoute + "/revert/stage", "POST", { messageID: forkUser.id, files: false })
      yield* request(forkRoute + "/revert/commit", "POST", {}, 204)
      const edited = "Say goodbye in one short sentence."
      yield* request(forkRoute + "/prompt", "POST", { text: edited, delivery: "steer" })
      const deadline = Date.now() + 90_000
      let regenerated = false
      while (Date.now() < deadline) {
        const { data } = yield* request<{data: SessionInfo}>(forkRoute)
        const history = yield* request<SessionMessagesResponse>(forkRoute + "/message?limit=30")
        if (data.outcome === "succeeded" && data.time.idle &&
            history.data.some(message => message.type === "user" && message.text === edited) &&
            history.data.some(message => message.type === "assistant" && message.time.completed && message.time.firstToken)) {
          regenerated = true
          break
        }
        yield* Effect.sleep("300 millis")
      }
      expect(regenerated).toBe(true)
      const parentHistory = yield* request<SessionMessagesResponse>(route + "/message?limit=30")
      expect(parentHistory.data).toContainEqual(expect.objectContaining({ id: first.userID, text: original }))
      yield* request(forkRoute, "DELETE", undefined, 204)
      yield* request(forkRoute, "GET", undefined, 404)
      yield* request(route, "DELETE", undefined, 204)
      yield* request(route, "GET", undefined, 404)
    }))
  }), 240_000)
