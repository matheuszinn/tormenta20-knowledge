import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it } from "vitest"
import { SERVER_NAME } from "../../src/ts/mcp/server.js"
import { SERVICE_NAME } from "../../src/ts/rest/server.js"

const REPO_ROOT = resolve(import.meta.dirname, "../..")
const pkg = JSON.parse(readFileSync(resolve(REPO_ROOT, "package.json"), "utf8")) as {
  name: string
  bin: Record<string, string>
  repository: { url: string }
}

describe("nome do pacote (2.0.0)", () => {
  it("publica como biblioteca-de-tanna-toh", () => {
    expect(pkg.name).toBe("biblioteca-de-tanna-toh")
    expect(pkg.repository.url).toContain("matheuszinn/tormenta20-knowledge")
  })

  it("expõe os comandos tanna-toh-mcp e tanna-toh-rest", () => {
    expect(pkg.bin).toEqual({
      "tanna-toh-mcp": "./dist/mcp/cli.js",
      "tanna-toh-rest": "./dist/rest/cli.js",
    })
  })

  it("o MCP e o REST se anunciam com o nome novo", () => {
    expect(SERVER_NAME).toBe("biblioteca-de-tanna-toh")
    expect(SERVICE_NAME).toBe("tanna-toh-rest")
  })
})
