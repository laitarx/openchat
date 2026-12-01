import { expect, test } from "bun:test"
import { integrations, integrationConfig } from "./plugin-catalog"

test("catalog never grants permissions or starts a connector", () => {
  expect(new Set(integrations.map((item) => item.id)).size).toBe(integrations.length)
  for (const item of integrations) {
    expect(new URL(item.docs).protocol).toBe("https:")
    const config = integrationConfig(item)
    if (!item.url) { expect(config).toBeUndefined(); continue }
    expect(Object.values(config!.mcp.servers)[0]).toEqual({ type: "remote", url: item.url, disabled: true, protocol: "auto" })
  }
})
