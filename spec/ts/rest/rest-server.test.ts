import { spawn, type ChildProcessByStdio } from "node:child_process"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import type { Readable } from "node:stream"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { callTool, type ToolResult } from "../../../src/ts/mcp/tools/index.js"

// ── Harness ───────────────────────────────────────────────────────────────────

const REPO_ROOT = resolve(import.meta.dirname, "../../..")
const CLI_SOURCE = resolve(REPO_ROOT, "src/ts/rest/cli.ts")
const DB_PATH = resolve(REPO_ROOT, "db/tormenta20.sqlite3")
const PACKAGE_VERSION = (
  JSON.parse(readFileSync(resolve(REPO_ROOT, "package.json"), "utf8")) as { version: string }
).version

// The parity assertions call `callTool` in this process, so point the lazy
// connection at the same database the spawned server uses.
process.env.TORMENTA20_DB_MODE = "path"
process.env.TORMENTA20_DB_PATH = DB_PATH

/** Environment for spawned servers: never inherit a stale DB target. */
function cleanEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env }
  delete env.TORMENTA20_DB_MODE
  delete env.TORMENTA20_DB_PATH
  return env
}

interface SpawnedRest {
  child: ChildProcessByStdio<null, Readable, Readable>
  /** Everything the server printed on stdout (must stay empty while serving). */
  state: { stdout: string; stderr: string }
  /** Resolves with the base URL parsed from the startup line (stderr). */
  ready: Promise<string>
}

/** Spawns the real CLI with tsx and waits for the startup URL. */
function spawnRest(args: string[]): SpawnedRest {
  const child = spawn(
    process.execPath,
    ["--import", "tsx", CLI_SOURCE, "--db", DB_PATH, ...args],
    { cwd: REPO_ROOT, env: cleanEnv(), stdio: ["ignore", "pipe", "pipe"] }
  )
  const state = { stdout: "", stderr: "" }
  let settled = false

  const ready = new Promise<string>((resolveReady, rejectReady) => {
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      rejectReady(new Error(`timeout esperando o servidor; stderr=${state.stderr}`))
    }, 30_000)

    child.stdout.setEncoding("utf8")
    child.stderr.setEncoding("utf8")
    child.stdout.on("data", (chunk: string) => {
      state.stdout += chunk
    })
    child.stderr.on("data", (chunk: string) => {
      state.stderr += chunk
      if (settled) return
      const match = /escutando em (http:\/\/\S+)/.exec(state.stderr)
      if (match === null) return
      settled = true
      clearTimeout(timer)
      resolveReady(match[1]!)
    })
    child.once("error", (error) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      rejectReady(error)
    })
    child.once("exit", (code) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      rejectReady(new Error(`servidor encerrou antes de escutar (code=${code}); stderr=${state.stderr}`))
    })
  })

  return { child, state, ready }
}

/** Runs the CLI to completion (for --help, --version and fatal paths). */
function runCli(
  args: string[],
  timeoutMs = 20_000,
  extraEnv: NodeJS.ProcessEnv = {}
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolveRun, rejectRun) => {
    const child = spawn(process.execPath, ["--import", "tsx", CLI_SOURCE, ...args], {
      cwd: REPO_ROOT,
      env: { ...cleanEnv(), ...extraEnv },
      stdio: ["ignore", "pipe", "pipe"],
    })
    let stdout = ""
    let stderr = ""
    child.stdout.setEncoding("utf8")
    child.stderr.setEncoding("utf8")
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk
    })
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk
    })
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs)
    child.once("error", (error) => {
      clearTimeout(timer)
      rejectRun(error)
    })
    child.once("exit", (code) => {
      clearTimeout(timer)
      resolveRun({ code, stdout, stderr })
    })
  })
}

/** Deep-copies a tool payload through JSON (the exact wire value). */
function toolPayload(result: ToolResult): unknown {
  return JSON.parse(result.content[0]!.text)
}

let server: SpawnedRest
let baseUrl: string

beforeAll(async () => {
  server = spawnRest(["--port", "0", "--host", "127.0.0.1"])
  baseUrl = await server.ready
}, 40_000)

afterAll(async () => {
  if (server === undefined) return
  if (server.child.exitCode !== null) return
  server.child.kill("SIGTERM")
  await new Promise<void>((resolveExit) => {
    const timer = setTimeout(() => {
      server.child.kill("SIGKILL")
      resolveExit()
    }, 5_000)
    server.child.once("exit", () => {
      clearTimeout(timer)
      resolveExit()
    })
  })
})

interface HttpResult {
  status: number
  headers: Headers
  body: any
}

async function request(path: string, init?: RequestInit): Promise<HttpResult> {
  const response = await fetch(`${baseUrl}${path}`, init)
  const text = await response.text()
  return { status: response.status, headers: response.headers, body: text.length > 0 ? JSON.parse(text) : undefined }
}

function postJson(path: string, body: unknown): Promise<HttpResult> {
  return request(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
}

// ── 1. /health ────────────────────────────────────────────────────────────────

describe("GET /health", () => {
  it("responde 200 com versão do pacote, banco resolvido e versão dos dados", async () => {
    const { status, body } = await request("/health")

    expect(status).toBe(200)
    expect(body.status).toBe("ok")
    expect(body.version).toBe(PACKAGE_VERSION)
    expect(body.database.path).toBe(DB_PATH)
    expect(body.database.mode).toBe("path")
    expect(typeof body.dataVersion).toBe("string")
    expect(Number.isNaN(Date.parse(body.dataVersion))).toBe(false)
  })

  it("não vaza detalhes além do documento de status", async () => {
    const { body } = await request("/health")
    expect(Object.keys(body).sort()).toEqual(["dataVersion", "database", "status", "version"])
    expect(Object.keys(body.database).sort()).toEqual(["mode", "path"])
  })
})

// ── 2. GET /v1/search ─────────────────────────────────────────────────────────

describe("GET /v1/search", () => {
  it("responde 200 com o mesmo envelope de `search_knowledge`", async () => {
    const { status, body } = await request("/v1/search?q=Intimida%C3%A7%C3%A3o&limit=3")

    expect(status).toBe(200)
    expect(body.query).toBe("Intimidação")
    expect(body.total).toBeGreaterThanOrEqual(body.returned)
    expect(body.returned).toBe(3)
    expect(body.results).toHaveLength(3)
    for (const result of body.results) {
      expect(result).toHaveProperty("id")
      expect(result).toHaveProperty("type")
      expect(result).toHaveProperty("name")
      expect(result).toHaveProperty("matchedBy")
      expect(Array.isArray(result.sources)).toBe(true)
    }
  })

  it("é idêntico ao payload de callTool('search_knowledge', …)", async () => {
    const args = { query: "Intimidação", limit: 3 }
    const http = await request("/v1/search?q=Intimida%C3%A7%C3%A3o&limit=3")
    expect(http.body).toEqual(toolPayload(await callTool("search_knowledge", args)))
  })

  it("pagina com `offset`, igual a callTool", async () => {
    const http = await request("/v1/search?q=Intimida%C3%A7%C3%A3o&limit=50&offset=50")
    expect(http.status).toBe(200)
    expect(http.body).toEqual(
      toolPayload(await callTool("search_knowledge", { query: "Intimidação", limit: 50, offset: 50 }))
    )
    const bad = await request("/v1/search?q=adaga&offset=-1")
    expect(bad.status).toBe(400)
  })

  it("mapeia `type` repetido e separado por vírgula para `types`", async () => {
    const http = await request("/v1/search?q=adaga&type=arma,item&limit=2")
    const expected = toolPayload(
      await callTool("search_knowledge", { query: "adaga", types: ["arma", "item"], limit: 2 })
    )
    expect(http.body).toEqual(expected)
  })

  it("conjunto vazio é 200 com total 0, não erro", async () => {
    const { status, body } = await request("/v1/search?q=xyzzy123naoexiste")
    expect(status).toBe(200)
    expect(body.total).toBe(0)
    expect(body.returned).toBe(0)
    expect(body.results).toEqual([])
    expect(typeof body.note).toBe("string")
  })

  it("carrega os campos estruturados (o mesmo bloco do MCP)", async () => {
    const { status, body } = await request("/v1/search?q=barbaro&type=classe&limit=1")
    expect(status).toBe(200)
    expect(body.results[0].fields.hit_points).toEqual({ initial: 24, per_level: 6 })
    // REST gets the compact shape too: progression trimmed, cut announced.
    expect(body.results[0].fields.progression).toHaveLength(5)
    expect(body.results[0].fields.truncated).toContain("progression")
    // Parity is not accidental: HTTP is `callTool` verbatim, fields included.
    expect(body).toEqual(
      toolPayload(
        await callTool("search_knowledge", { query: "barbaro", types: ["classe"], limit: 1 })
      )
    )
  })

  it("o equipamento carrega as colunas mecânicas (armadura)", async () => {
    const { status, body } = await request("/v1/search?q=cota%20de%20malha&type=armadura&limit=1")
    expect(status).toBe(200)
    expect(body.results[0].fields).toMatchObject({ defense_bonus: 6, armor_penalty: -2 })
    expect(body).toEqual(
      toolPayload(
        await callTool("search_knowledge", {
          query: "cota de malha",
          types: ["armadura"],
          limit: 1,
        })
      )
    )
  })
})

// ── 3. GET /v1/entities/:type/:id ─────────────────────────────────────────────

describe("GET /v1/entities/:type/:id", () => {
  it("devolve a entidade completa quando existe (200)", async () => {
    const { status, body } = await request("/v1/entities/arma/adaga")
    expect(status).toBe(200)
    expect(body.found).toBe(true)
    expect(body.entity.id).toBe("adaga")
    expect(body.entity.type).toBe("arma")
    expect(typeof body.entity.description).toBe("string")
    expect(body.entity.sources.length).toBeGreaterThan(0)
    // The mechanical columns travel over HTTP too (no compact cap on get_entity).
    expect(body.entity.fields).toMatchObject({ damage: "1d4", damage_type: "perfuracao" })
  })

  it("é idêntico ao payload de callTool('get_entity', …)", async () => {
    const http = await request("/v1/entities/arma/adaga")
    expect(http.body).toEqual(toolPayload(await callTool("get_entity", { id: "adaga", type: "arma" })))
  })

  it("a entidade completa inclui os campos estruturados (classe), sem cortes", async () => {
    const { status, body } = await request("/v1/entities/classe/barbaro")
    expect(status).toBe(200)
    expect(body.entity.fields.hit_points).toEqual({ initial: 24, per_level: 6 })
    // `get_entity` is the "pay for detail" step: all 20 levels, no `truncated`.
    expect(body.entity.fields.progression).toHaveLength(20)
    expect(body.entity.fields.truncated).toBeUndefined()
    expect(body).toEqual(
      toolPayload(await callTool("get_entity", { id: "barbaro", type: "classe" }))
    )
  })

  it("ausência é 200 com found: false, não erro", async () => {
    const { status, body } = await request("/v1/entities/arma/xyzzy123")
    expect(status).toBe(200)
    expect(body.found).toBe(false)
    expect(typeof body.note).toBe("string")
  })

  it("tipo reservado (`npc`) vira o erro INVALID_INPUT da ferramenta (400)", async () => {
    const { status, body } = await request("/v1/entities/npc/x")
    expect(status).toBe(400)
    expect(body.error).toBe("INVALID_INPUT")
    expect(typeof body.message).toBe("string")
    expect(typeof body.hint).toBe("string")
  })
})

// ── 4. POST /v1/effects/search ────────────────────────────────────────────────

describe("POST /v1/effects/search", () => {
  it("é idêntico ao payload de callTool('search_effects', …)", async () => {
    const args = { target: "Intimidação", operation: "bonus", limit: 5 }
    const http = await postJson("/v1/effects/search", args)
    expect(http.status).toBe(200)
    expect(http.body).toEqual(toolPayload(await callTool("search_effects", args)))
  })

  it("recusa minValue > maxValue com 400 e o erro da ferramenta", async () => {
    const { status, body } = await postJson("/v1/effects/search", { minValue: 10, maxValue: 1 })
    expect(status).toBe(400)
    expect(body.error).toBe("INVALID_INPUT")
    expect(body.message).toContain("minValue")
  })

  it("aceita classId no corpo com paridade HTTP↔callTool", async () => {
    const args = {
      target: "ataque",
      entityTypes: ["poder"],
      classId: "guerreiro",
      limit: 50,
    }
    const http = await postJson("/v1/effects/search", args)
    expect(http.status).toBe(200)
    expect(http.body).toEqual(toolPayload(await callTool("search_effects", args)))

    const ids = http.body.results.map((result: any) => result.id)
    expect(ids).toContain("valentao_guerreiro")
    expect(ids).not.toContain("valentao_lutador")
  })

  it("classId vazio → 400 com o erro da ferramenta", async () => {
    const { status, body } = await postJson("/v1/effects/search", { classId: " " })
    expect(status).toBe(400)
    expect(body.error).toBe("INVALID_INPUT")
    expect(body.message).toContain("classId")
  })

  it("aceita originId no corpo com paridade HTTP↔callTool", async () => {
    const args = {
      target: "Intimidação",
      entityTypes: ["poder"],
      originId: "capanga",
      limit: 50,
    }
    const http = await postJson("/v1/effects/search", args)
    expect(http.status).toBe(200)
    expect(http.body).toEqual(toolPayload(await callTool("search_effects", args)))

    const ids = http.body.results.map((result: any) => result.id)
    expect(ids).toContain("confissao")
  })

  it("originId vazio → 400 com o erro da ferramenta", async () => {
    const { status, body } = await postJson("/v1/effects/search", { originId: " " })
    expect(status).toBe(400)
    expect(body.error).toBe("INVALID_INPUT")
    expect(body.message).toContain("originId")
  })
})

// ── 5. POST /v1/rules/search ──────────────────────────────────────────────────

describe("POST /v1/rules/search", () => {
  it("é idêntico ao payload de callTool('search_rules', …)", async () => {
    const args = { query: "iniciativa", types: ["regra"], limit: 3 }
    const http = await postJson("/v1/rules/search", args)
    expect(http.status).toBe(200)
    expect(http.body).toEqual(toolPayload(await callTool("search_rules", args)))
  })

  it("query ausente vira 400 com erro da ferramenta", async () => {
    const { status, body } = await postJson("/v1/rules/search", {})
    expect(status).toBe(400)
    expect(body.error).toBe("INVALID_INPUT")
    expect(body.message).toContain("query")
  })
})

// ── 6. Entrada inválida e roteamento ─────────────────────────────────────────

describe("semântica de erro e status", () => {
  it("q vazio → 400 INVALID_INPUT", async () => {
    const { status, body } = await request("/v1/search?q=")
    expect(status).toBe(400)
    expect(body.error).toBe("INVALID_INPUT")
    expect(typeof body.hint).toBe("string")
  })

  it("limit=-1 → 400", async () => {
    const { status, body } = await request("/v1/search?q=adaga&limit=-1")
    expect(status).toBe(400)
    expect(body.error).toBe("INVALID_INPUT")
  })

  it("JSON malformado → 400, nunca 500", async () => {
    const { status, body } = await request("/v1/effects/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{isto não é json",
    })
    expect(status).toBe(400)
    expect(body.error).toBe("INVALID_INPUT")
    expect(body).not.toHaveProperty("stack")
  })

  it("JSON válido que não é objeto → 400", async () => {
    const { status, body } = await request("/v1/effects/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "[]",
    })
    expect(status).toBe(400)
    expect(body.error).toBe("INVALID_INPUT")
  })

  it("rota desconhecida → 404 com corpo JSON", async () => {
    const { status, body } = await request("/v1/nao-existe")
    expect(status).toBe(404)
    expect(body.error).toBe("NOT_FOUND")
  })

  it("método errado → 405 com cabeçalho Allow", async () => {
    const get = await request("/v1/effects/search")
    expect(get.status).toBe(405)
    expect(get.headers.get("allow")).toBe("POST")
    expect(get.body.error).toBe("METHOD_NOT_ALLOWED")

    const post = await postJson("/v1/search", { query: "x" })
    expect(post.status).toBe(405)
    expect(post.headers.get("allow")).toBe("GET")

    const del = await request("/health", { method: "DELETE" })
    expect(del.status).toBe(405)
    expect(del.headers.get("allow")).toBe("GET")
  })

  it("não imprime nada em stdout enquanto serve", () => {
    expect(server.state.stdout).toBe("")
    // O log de inicialização vai para stderr.
    expect(server.state.stderr).toContain("escutando em")
    expect(server.state.stderr).toContain(DB_PATH)
  })
})

// ── 7. CLI ────────────────────────────────────────────────────────────────────

describe("CLI `tanna-toh-rest`", () => {
  it('recusa o modo removido TORMENTA20_DB_MODE="create_on_build"', async () => {
    const result = await runCli([], 20_000, { TORMENTA20_DB_MODE: "create_on_build" })
    expect(result.code).not.toBe(0)
    expect(result.stderr).toContain('TORMENTA20_DB_MODE="create_on_build" foi removido no 2.0.0')
    expect(result.stdout).toBe("")
  })

  it("--db com caminho inexistente sai != 0, mensagem clara em stderr e sem stack trace", async () => {
    const result = await runCli(["--db", resolve(REPO_ROOT, "db/nao-existe.sqlite3")])
    expect(result.code).not.toBe(0)
    expect(result.stderr).toContain("banco de dados não encontrado")
    expect(result.stderr).not.toContain("    at ")
    expect(result.stdout.trim()).toBe("")
  })

  it("--db com arquivo que não é SQLite sai != 0 sem stack trace", async () => {
    const result = await runCli(["--db", resolve(REPO_ROOT, "package.json")])
    expect(result.code).not.toBe(0)
    expect(result.stderr).toContain("não é um banco SQLite válido")
    expect(result.stderr).not.toContain("    at ")
  })

  it("--version imprime a versão do pacote", async () => {
    const result = await runCli(["--version"])
    expect(result.code).toBe(0)
    expect(result.stdout.trim()).toBe(PACKAGE_VERSION)
  })

  it("--help lista as rotas e as opções", async () => {
    const result = await runCli(["--help"])
    expect(result.code).toBe(0)
    expect(result.stdout).toContain("/v1/search")
    expect(result.stdout).toContain("/v1/entities/:type/:id")
    expect(result.stdout).toContain("--port")
  })
})
