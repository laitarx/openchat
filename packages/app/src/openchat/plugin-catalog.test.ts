import { expect, test } from "bun:test"
import { integrations, integrationConfig, customIntegration, integrationServerName, managedRemoteRegistration } from "./plugin-catalog"

test("catalog never grants permissions or starts a connector", () => {
  expect(new Set(integrations.map((item) => item.id)).size).toBe(integrations.length)
  for (const item of integrations) {
    expect(new URL(item.docs).protocol).toBe("https:")
    const config = integrationConfig(item)
    if (!item.url) { expect(config).toBeUndefined(); continue }
    expect(Object.values(config!.mcp.servers)[0]).toEqual({ type: "remote", url: item.url, disabled: true, protocol: "auto" })
  }
})

test("custom remote configuration requires a valid explicit name and HTTPS endpoint without credentials", () => {
  for (const endpoint of ["http://example.com/mcp", "https://u:p@example.com/mcp", "https://example.com/mcp?token=secret", "https://example.com/mcp#secret", "file:///C:/secret", "invalid"]) {
    expect(customIntegration("my_server", endpoint)).toBeUndefined()
  }
  expect(customIntegration("bad name", "https://example.com/mcp")).toBeUndefined()
  const entry = customIntegration("Example", "https://example.com/mcp")!
  expect(integrationServerName(entry)).toBe("openchat_custom_example")
  expect(integrationConfig(entry)?.mcp.servers["openchat_custom_example"]?.disabled).toBe(true)
})


test("saved registration controls only expose simple credential-free directory entries", () => {
  const config = { type: "remote", url: "https://example.com/mcp", disabled: true, protocol: "auto" }
  expect(managedRemoteRegistration("openchat_example", config)).toEqual({ name: "openchat_example", url: config.url, disabled: true })
  expect(managedRemoteRegistration("openchat_example", { ...config, disabled: false })?.disabled).toBe(false)
  expect(managedRemoteRegistration("other", config)).toBeUndefined()
  expect(managedRemoteRegistration("openchat_example", { ...config, headers: { Authorization: "secret" } })).toBeUndefined()
  expect(managedRemoteRegistration("openchat_example", { ...config, url: "https://user:secret@example.com/mcp" })).toBeUndefined()
  expect(managedRemoteRegistration("openchat_example", { ...config, url: "https://example.com/mcp?token=secret" })).toBeUndefined()
  expect(managedRemoteRegistration("openchat_supabase", { ...config, url: "https://mcp.supabase.com/mcp?read_only=true" })).toBeDefined()
})
