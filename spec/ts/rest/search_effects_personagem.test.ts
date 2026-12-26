import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { callTool } from "../../../src/ts/mcp/tools/index.js"
import { createRestServer } from "../../../src/ts/rest/server.js"

const rest = createRestServer({ port: 0 })
let url: string

beforeAll(async () => {
  ;({ url } = await rest.listen())
})

afterAll(() => {
  rest.server.close()
})

async function post(body: unknown) {
  const response = await fetch(`${url}/v1/effects/search`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  return { status: response.status, text: await response.text() }
}

describe("POST /v1/effects/search — character", () => {
  it.each([false, true])("payload idêntico ao do MCP (verbose: %s)", async (verbose) => {
    const args = { target: "Enganação", character: { raca: "hynne" }, verbose }
    const { status, text } = await post(args)
    const mcp = await callTool("search_effects", args)
    expect(status).toBe(200)
    expect(text).toBe(mcp.content[0]!.text)
    expect(JSON.parse(text).results[0]).toHaveProperty("eligibility")
  })

  it.each([{ nivel: 0 }, "hynne", { raca: "elfa" }])("400 INVALID_INPUT para %j", async (character) => {
    const { status, text } = await post({ target: "Enganação", character })
    expect(status).toBe(400)
    expect(JSON.parse(text)).toMatchObject({ error: "INVALID_INPUT", hint: expect.any(String) })
  })
})
