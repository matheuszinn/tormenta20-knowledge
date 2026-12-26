/**
 * HTTP/REST transport for the Tormenta20 knowledge base (SPEC §8).
 *
 * This module is a **transport adapter only**. Every route parses the request
 * into tool arguments and delegates to {@link callTool} from
 * `../mcp/tools/index.js` — the same SDK-free dispatcher the MCP server uses.
 * No route calls `Knowledge.*` directly, re-implements validation, filtering,
 * ranking or compaction, or reshapes the payload: the response body is the
 * tool's `content[0].text`, verbatim.
 *
 * That single rule is what makes `REST ≡ MCP`: the same request through both
 * transports produces the same JSON document.
 *
 * Constraints inherited from the tool layer:
 *
 * - **No `@modelcontextprotocol/*` import.** The REST server works with the
 *   optional MCP peer absent.
 * - **Read-only.** No writes, no SQL, no table names and no file paths from the
 *   client; the only client-controlled values are tool arguments, which the
 *   tools validate.
 * - **No new dependencies.** `node:http` and `node:url` only.
 */

import { createServer } from "node:http"
import type { IncomingMessage, Server, ServerResponse } from "node:http"
import { readFileSync, statSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { callTool } from "../mcp/tools/index.js"
import { database } from "../database.js"

/** Default bind address: loopback. Exposing the server is an explicit choice. */
export const DEFAULT_HOST = "127.0.0.1"

/** Default port used by the CLI. `0` means "let the OS pick one". */
export const DEFAULT_PORT = 3000

/** Service name used in logs and the health document. */
export const SERVICE_NAME = "tanna-toh-rest"

/** Maximum accepted request body: 1 MiB. Tool arguments are tiny. */
export const MAX_BODY_BYTES = 1024 * 1024

// ── Public types ──────────────────────────────────────────────────────────────

/** Options accepted by {@link createRestServer}. */
export interface RestServerOptions {
  /** Bind address. Defaults to `127.0.0.1` (loopback only). */
  host?: string
  /** Bind port. Defaults to `0` (ephemeral) in the factory; the CLI uses 3000. */
  port?: number
  /** Package version reported by `/health`. Defaults to the resolved package. */
  version?: string
}

/** The address a listening server is reachable at. */
export interface RestServerAddress {
  host: string
  port: number
  /** Absolute base URL, e.g. `http://127.0.0.1:3000`. */
  url: string
}

/** A REST server handle: the underlying `node:http` server plus lifecycle helpers. */
export interface RestServer {
  /** The `node:http` server. Exposed for advanced embedding (keep-alive, TLS…). */
  readonly server: Server
  /** Starts listening and resolves with the bound address. */
  listen: () => Promise<RestServerAddress>
  /** Stops accepting connections, drains them and resolves when closed. */
  close: () => Promise<void>
}

/** Body of `/health`. Contains no paths beyond the resolved database. */
export interface HealthPayload {
  status: "ok" | "degraded"
  version: string
  database: {
    path: string
    mode: string
  }
  /** ISO timestamp of the database file mtime, or `null` when unreadable. */
  dataVersion: string | null
}

// ── Package version ───────────────────────────────────────────────────────────

/**
 * Resolves the `biblioteca-de-tanna-toh` package version by walking up from this file.
 *
 * Works both from `src/ts/rest/server.ts` (tsx) and `dist/rest/server.js`, and
 * falls back to `"0.0.0"` so importing the factory never throws.
 */
function resolvePackageVersion(): string {
  let directory = dirname(fileURLToPath(import.meta.url))
  for (let depth = 0; depth < 6; depth += 1) {
    try {
      const parsed = JSON.parse(readFileSync(join(directory, "package.json"), "utf8")) as {
        name?: unknown
        version?: unknown
      }
      if (parsed.name === "biblioteca-de-tanna-toh" && typeof parsed.version === "string") {
        return parsed.version
      }
    } catch {
      // Not readable here — keep walking up.
    }
    const parent = dirname(directory)
    if (parent === directory) break
    directory = parent
  }
  return "0.0.0"
}

// ── HTTP helpers ──────────────────────────────────────────────────────────────

/** Writes a JSON response with the right content type. */
function sendJson(response: ServerResponse, status: number, payload: unknown): void {
  if (response.headersSent || response.writableEnded) return
  const body = JSON.stringify(payload)
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
  })
  response.end(body)
}

/** Writes a body that is already JSON (the tool's `content[0].text`). */
function sendRawJson(response: ServerResponse, status: number, body: string): void {
  if (response.headersSent || response.writableEnded) return
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
  })
  response.end(body)
}

/** A small PT-BR empty-query error, mirroring the tool error body shape. */
function invalidInput(message: string, hint?: string): Record<string, string> {
  return hint === undefined
    ? { error: "INVALID_INPUT", message }
    : { error: "INVALID_INPUT", message, hint }
}

// ── Argument parsing ──────────────────────────────────────────────────────────

/** A query-string scalar, or `undefined` when absent. Repeated values: first wins. */
function scalar(params: URLSearchParams, name: string): string | undefined {
  const values = params.getAll(name)
  return values.length > 0 ? values[0] : undefined
}

/**
 * A repeatable/comma-separated list (`type=item&type=poder`, `type=item,poder`).
 *
 * Values are not filtered: an empty entry (`type=`) reaches the tool and is
 * rejected there with the canonical `INVALID_INPUT` error.
 */
function list(params: URLSearchParams, name: string): string[] | undefined {
  const raw = params.getAll(name)
  if (raw.length === 0) return undefined
  return raw.flatMap((value) => value.split(",")).map((value) => value.trim())
}

/**
 * Parses an integer query parameter.
 *
 * Non-numeric values are returned as the original string on purpose: the tool
 * validator rejects them with the canonical PT-BR message, so REST and MCP
 * produce the same error.
 */
function integerParam(params: URLSearchParams, name: string): unknown {
  const raw = scalar(params, name)
  if (raw === undefined) return undefined
  const trimmed = raw.trim()
  return /^-?\d+$/.test(trimmed) ? Number(trimmed) : raw
}

/** Same idea as {@link integerParam}, for booleans. */
function booleanParam(params: URLSearchParams, name: string): unknown {
  const raw = scalar(params, name)
  if (raw === undefined) return undefined
  const trimmed = raw.trim()
  if (trimmed === "true") return true
  if (trimmed === "false") return false
  return raw
}

/** Converts `GET /v1/search` into `search_knowledge` arguments. */
function searchKnowledgeArgs(params: URLSearchParams): Record<string, unknown> {
  const args: Record<string, unknown> = { query: scalar(params, "q") }
  const types = list(params, "type")
  if (types !== undefined) args["types"] = types
  const limit = integerParam(params, "limit")
  if (limit !== undefined) args["limit"] = limit
  const offset = integerParam(params, "offset")
  if (offset !== undefined) args["offset"] = offset
  const bookIds = list(params, "bookIds")
  if (bookIds !== undefined) args["bookIds"] = bookIds
  const includeIndex = booleanParam(params, "includeIndex")
  if (includeIndex !== undefined) args["includeIndex"] = includeIndex
  const verbose = booleanParam(params, "verbose")
  if (verbose !== undefined) args["verbose"] = verbose
  for (const field of ["ndMin", "ndMax"]) {
    const raw = params.get(field)
    if (raw !== null) args[field] = raw.trim() !== "" && Number.isFinite(Number(raw)) ? Number(raw) : raw
  }
  for (const field of ["creatureType", "movement"]) {
    const value = params.get(field)
    if (value !== null) args[field] = value
  }
  if (args["query"] === undefined && ["ndMin", "ndMax", "creatureType", "movement"].some((field) => field in args)) {
    args["query"] = ""
  }
  return args
}

/** Decodes a path segment, returning `null` for malformed percent-encoding. */
function decodeSegment(segment: string): string | null {
  try {
    return decodeURIComponent(segment)
  } catch {
    return null
  }
}

// ── Tool dispatch ─────────────────────────────────────────────────────────────

/** Maps the tool's error code onto an HTTP status. Internal errors are 500. */
function statusForError(body: string): number {
  try {
    const parsed = JSON.parse(body) as { error?: unknown }
    return parsed.error === "INTERNAL_ERROR" ? 500 : 400
  } catch {
    return 500
  }
}

/**
 * Calls the tool and writes its payload as the HTTP body.
 *
 * - `isError` unset → 200 (empty result sets and `found: false` are data).
 * - `INVALID_INPUT` / `UNKNOWN_TOOL` → 400.
 * - `INTERNAL_ERROR` → 500 with the tool's generic message.
 */
async function dispatch(
  response: ServerResponse,
  name: string,
  args: unknown
): Promise<void> {
  const result = await callTool(name, args)
  const body = result.content[0]?.text ?? "{}"
  const status = result.isError === true ? statusForError(body) : 200
  sendRawJson(response, status, body)
}

/** Reads the request body, enforcing {@link MAX_BODY_BYTES}. */
function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    let settled = false

    request.on("data", (chunk: Buffer) => {
      if (settled) return
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        settled = true
        reject(new Error("BODY_TOO_LARGE"))
        return
      }
      chunks.push(chunk)
    })
    request.on("end", () => {
      if (settled) return
      settled = true
      resolve(Buffer.concat(chunks).toString("utf8"))
    })
    request.on("error", (error) => {
      if (settled) return
      settled = true
      reject(error)
    })
  })
}

/** Parses a JSON request body; malformed bodies become a 400, never a 500. */
async function parseJsonBody(
  request: IncomingMessage,
  response: ServerResponse
): Promise<{ ok: true; value: unknown } | { ok: false }> {  let raw: string
  try {
    raw = await readBody(request)
  } catch (error) {
    if (error instanceof Error && error.message === "BODY_TOO_LARGE") {
      sendJson(
        response,
        413,
        invalidInput(
          `O corpo da requisição excede ${MAX_BODY_BYTES} bytes.`,
          "Envie apenas os argumentos da ferramenta."
        )
      )
    } else {
      sendJson(response, 400, invalidInput("Não foi possível ler o corpo da requisição."))
    }
    return { ok: false }
  }

  try {
    return { ok: true, value: JSON.parse(raw) }
  } catch {
    sendJson(
      response,
      400,
      invalidInput(
        "O corpo da requisição não é JSON válido.",
        'Envie um objeto JSON, por exemplo {"query": "iniciativa"}.'
      )
    )
    return { ok: false }
  }
}

/** The only valid body shape is a JSON object (the tool's argument record). */
function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

// ── Routes ────────────────────────────────────────────────────────────────────

interface Route {
  method: "GET" | "POST"
  /** Returns the path parameters, or `null` when the path does not match. */
  match: (pathname: string) => Record<string, string> | null
  handle: (request: IncomingMessage, response: ServerResponse, params: Record<string, string>) => Promise<void>
}

/** Builds the health document from the library's resolved database. */
function healthPayload(version: string): HealthPayload {
  let dataVersion: string | null = null
  let mode = "built_in"
  let path = ""
  try {
    mode = database.mode
    path = database.dbPath
    dataVersion = statSync(path).mtime.toISOString()
  } catch {
    // A missing/unreadable database is reported as degraded; the query path
    // will surface the actionable error on the first request.
  }
  return {
    status: dataVersion === null ? "degraded" : "ok",
    version,
    database: { path, mode },
    dataVersion,
  }
}

const ENTITY_PATH = /^\/v1\/entities\/([^/]+)\/([^/]+)$/

/** The route table. Path matching and method matching are separate: 405 vs 404. */
function routesFor(version: string): Route[] {
  return [
    {
      method: "GET",
      match: (pathname) => (pathname === "/health" ? {} : null),
      handle: async (_request, response) => {
        sendJson(response, 200, healthPayload(version))
      },
    },
    {
      method: "GET",
      match: (pathname) => (pathname === "/v1/search" ? {} : null),
      handle: async (request, response) => {
        const url = new URL(request.url ?? "/", "http://localhost")
        await dispatch(response, "search_knowledge", searchKnowledgeArgs(url.searchParams))
      },
    },
    {
      method: "GET",
      match: (pathname) => {
        const match = ENTITY_PATH.exec(pathname)
        if (match === null) return null
        const type = decodeSegment(match[1]!)
        const id = decodeSegment(match[2]!)
        if (type === null || id === null) return null
        return { type, id }
      },
      handle: async (_request, response, params) => {
        await dispatch(response, "get_entity", { id: params["id"], type: params["type"] })
      },
    },
    {
      method: "POST",
      match: (pathname) => (pathname === "/v1/effects/search" ? {} : null),
      handle: async (request, response) => {
        const body = await parseJsonBody(request, response)
        if (!body.ok) return
        if (!isJsonObject(body.value)) {
          sendJson(
            response,
            400,
            invalidInput(
              "O corpo da requisição precisa ser um objeto JSON.",
              'Envie os argumentos da ferramenta, por exemplo {"target": "Intimidação"}.'
            )
          )
          return
        }
        await dispatch(response, "search_effects", body.value)
      },
    },
    {
      method: "POST",
      match: (pathname) => (pathname === "/v1/rules/search" ? {} : null),
      handle: async (request, response) => {
        const body = await parseJsonBody(request, response)
        if (!body.ok) return
        if (!isJsonObject(body.value)) {
          sendJson(
            response,
            400,
            invalidInput(
              "O corpo da requisição precisa ser um objeto JSON.",
              'Envie os argumentos da ferramenta, por exemplo {"query": "iniciativa"}.'
            )
          )
          return
        }
        await dispatch(response, "search_rules", body.value)
      },
    },
  ]
}

// ── Request handling ──────────────────────────────────────────────────────────

/**
 * Handles one HTTP request.
 *
 * Exported for embedding and fine-grained tests; the server factory is the
 * supported entry point (`createRestServer`).
 */
export async function handleRequest(
  request: IncomingMessage,
  response: ServerResponse,
  version = resolvePackageVersion()
): Promise<void> {
  let pathname: string
  try {
    pathname = new URL(request.url ?? "/", "http://localhost").pathname
  } catch {
    sendJson(response, 400, invalidInput("URL inválida."))
    return
  }

  const method = request.method ?? "GET"
  const routes = routesFor(version)
  const pathMatches: Array<{ route: Route; params: Record<string, string> }> = []
  for (const route of routes) {
    const params = route.match(pathname)
    if (params !== null) pathMatches.push({ route, params })
  }

  if (pathMatches.length === 0) {
    sendJson(response, 404, {
      error: "NOT_FOUND",
      message: `Rota não encontrada: ${method} ${pathname}.`,
      hint: "Consulte /health ou a documentação em docs/rest.md.",
    })
    return
  }

  const selected = pathMatches.find((entry) => entry.route.method === method)
  if (selected === undefined) {
    const allow = [...new Set(pathMatches.map((entry) => entry.route.method))].join(", ")
    response.setHeader("Allow", allow)
    sendJson(response, 405, {
      error: "METHOD_NOT_ALLOWED",
      message: `O método ${method} não é aceito em ${pathname}.`,
      hint: `Métodos aceitos: ${allow}.`,
    })
    return
  }

  await selected.route.handle(request, response, selected.params)
}

// ── Factory ───────────────────────────────────────────────────────────────────

/** Formats an `address()` result into a base URL, bracketing IPv6 hosts. */
function toAddress(host: string, port: number): RestServerAddress {
  const formattedHost = host.includes(":") ? `[${host}]` : host
  return { host, port, url: `http://${formattedHost}:${port}` }
}

/**
 * Creates the REST server without starting it.
 *
 * @param options - Bind host/port and the version reported by `/health`.
 * @returns A {@link RestServer}; call `listen()` to start accepting requests.
 *
 * @example
 * ```ts
 * import { createRestServer } from "biblioteca-de-tanna-toh/rest"
 *
 * const rest = createRestServer({ port: 0 })
 * const { url } = await rest.listen()
 * console.log(url) // http://127.0.0.1:54321
 * ```
 */
export function createRestServer(options: RestServerOptions = {}): RestServer {
  const host = options.host ?? DEFAULT_HOST
  const port = options.port ?? 0
  const version = options.version ?? resolvePackageVersion()

  const server = createServer((request, response) => {
    void handleRequest(request, response, version).catch((error: unknown) => {
      const detail = error instanceof Error ? error.stack ?? error.message : String(error)
      console.error(`[${SERVICE_NAME}] erro interno: ${detail}`)
      if (response.headersSent || response.writableEnded) {
        response.end()
        return
      }
      sendJson(response, 500, {
        error: "INTERNAL_ERROR",
        message: "Erro interno no servidor REST.",
        hint: "Consulte o stderr do servidor para o detalhe.",
      })
    })
  })

  return {
    server,
    listen: () =>
      new Promise<RestServerAddress>((resolve, reject) => {
        const onError = (error: Error): void => {
          server.off("listening", onListening)
          reject(error)
        }
        const onListening = (): void => {
          server.off("error", onError)
          const address = server.address()
          if (address === null || typeof address === "string") {
            reject(new Error("não foi possível resolver o endereço do servidor"))
            return
          }
          resolve(toAddress(host, address.port))
        }
        server.once("error", onError)
        server.once("listening", onListening)
        server.listen(port, host)
      }),
    close: () =>
      new Promise<void>((resolve, reject) => {
        if (!server.listening) {
          resolve()
          return
        }
        server.close((error) => {
          if (error) reject(error)
          else resolve()
        })
      }),
  }
}
