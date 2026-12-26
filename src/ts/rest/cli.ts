#!/usr/bin/env node
/**
 * `tanna-toh-rest` — the HTTP entry point of the Tormenta20 knowledge base.
 *
 * Usage:
 *   tanna-toh-rest                          # 127.0.0.1:3000, bundled database
 *   tanna-toh-rest --port 0                 # ephemeral port
 *   tanna-toh-rest --host 0.0.0.0 --port 8080
 *   tanna-toh-rest --db <path>              # another copy of the database
 *   tanna-toh-rest --help
 *   tanna-toh-rest --version
 *
 * **stdout stays empty while serving.** `stdout` is reserved for `--help` and
 * `--version`; every log goes to stderr. The bind address defaults to loopback
 * (`127.0.0.1`): exposing the server on all interfaces is an explicit choice.
 *
 * The database path is validated here, before the first query: it must exist,
 * be a readable regular file and carry the SQLite magic bytes. The client never
 * supplies it — the path comes from this CLI or from `TORMENTA20_DB_PATH`.
 */

import { accessSync, closeSync, constants, openSync, readFileSync, readSync, statSync } from "node:fs"
import type { Stats } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
// Only a string constant: database.ts reads the environment lazily, so this
// static import does not open the database before the CLI configures it.
import { REMOVED_CREATE_ON_BUILD } from "../database.js"
import { DEFAULT_HOST, DEFAULT_PORT } from "./server.js"
import type { RestServerAddress } from "./server.js"
// Only a string constant (no dependencies): the attribution logged at startup.
import { AVISO_LEGAL } from "../aviso-legal.js"

const PROGRAM = "tanna-toh-rest"

/** First 16 bytes of every SQLite 3 database file. */
const SQLITE_MAGIC = "SQLite format 3\u0000"

const USAGE = `Uso: ${PROGRAM} [opções]

Servidor HTTP (REST) da base de conhecimento de Tormenta20.

Rotas:
  GET  /health
  GET  /v1/search?q=...&type=...&limit=10&offset=0
  GET  /v1/entities/:type/:id
  POST /v1/effects/search
  POST /v1/rules/search

Opções:
  -p, --port <porta>   Porta HTTP (padrão ${DEFAULT_PORT}; 0 = aleatória).
      --host <host>    Endereço de escuta (padrão ${DEFAULT_HOST}; use 0.0.0.0 para expor).
  -d, --db <caminho>   Usa outro arquivo SQLite em vez do banco distribuído com o pacote.
  -h, --help           Mostra esta ajuda.
  -V, --version        Mostra a versão do pacote.

Variáveis de ambiente:
  TORMENTA20_DB_MODE   "built_in" (padrão) ou "path" (somente leitura).
  TORMENTA20_DB_PATH   Caminho do banco quando o modo é "path".

O servidor é somente leitura: nada é escrito no banco.

Projeto de fã não oficial. Conteúdo de Tormenta20 © Jambô Editora, todos os
direitos reservados; compre os livros em https://jamboeditora.com.br.`

/** Logs to stderr — stdout stays empty while the server is running. */
function log(message: string): void {
  console.error(`[${PROGRAM}] ${message}`)
}

/** Prints a fatal error to stderr and exits non-zero (never a stack trace). */
function fatal(message: string): never {
  console.error(`${PROGRAM}: ${message}`)
  process.exit(1)
}

// ── Package metadata ──────────────────────────────────────────────────────────

/**
 * Reads the package version by walking up from this file.
 *
 * Works both from `src/ts/rest/cli.ts` (tsx) and `dist/rest/cli.js`; a
 * published package always ships a `package.json` at its root.
 */
function readPackageVersion(): string {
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

// ── Arguments ─────────────────────────────────────────────────────────────────

interface CliOptions {
  port?: number
  host?: string
  db?: string
}

interface ParsedArguments {
  action: "serve" | "help" | "version"
  options: CliOptions
}

/** Parses a port string; anything outside 0–65535 exits with usage. */
function parsePort(value: string): number {
  if (!/^\d+$/.test(value.trim())) {
    fatal(`porta inválida: ${JSON.stringify(value)} (use um inteiro entre 0 e 65535).`)
  }
  const port = Number(value)
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    fatal(`porta inválida: ${JSON.stringify(value)} (use um inteiro entre 0 e 65535).`)
  }
  return port
}

/** Parses `process.argv`; unknown or malformed arguments exit with usage. */
function parseArguments(argv: string[]): ParsedArguments {
  const options: CliOptions = {}

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]

    if (argument === "-h" || argument === "--help") {
      return { action: "help", options }
    }
    if (argument === "-V" || argument === "--version") {
      return { action: "version", options }
    }
    if (argument === "--port" || argument === "-p") {
      const value = argv[index + 1]
      if (value === undefined || value.startsWith("-")) {
        console.error(`${PROGRAM}: a opção ${argument} exige uma porta.\n`)
        console.error(USAGE)
        process.exit(1)
      }
      options.port = parsePort(value)
      index += 1
      continue
    }
    if (argument.startsWith("--port=")) {
      options.port = parsePort(argument.slice("--port=".length))
      continue
    }
    if (argument === "--host") {
      const value = argv[index + 1]
      if (value === undefined || value.trim().length === 0) {
        console.error(`${PROGRAM}: a opção --host exige um endereço.\n`)
        console.error(USAGE)
        process.exit(1)
      }
      options.host = value
      index += 1
      continue
    }
    if (argument.startsWith("--host=")) {
      const value = argument.slice("--host=".length)
      if (value.trim().length === 0) {
        console.error(`${PROGRAM}: a opção --host exige um endereço.\n`)
        console.error(USAGE)
        process.exit(1)
      }
      options.host = value
      continue
    }
    if (argument === "--db" || argument === "-d") {
      const value = argv[index + 1]
      if (value === undefined || value.startsWith("-")) {
        console.error(`${PROGRAM}: a opção ${argument} exige um caminho.\n`)
        console.error(USAGE)
        process.exit(1)
      }
      options.db = value
      index += 1
      continue
    }
    if (argument.startsWith("--db=")) {
      const value = argument.slice("--db=".length)
      if (value.length === 0) {
        console.error(`${PROGRAM}: a opção --db exige um caminho.\n`)
        console.error(USAGE)
        process.exit(1)
      }
      options.db = value
      continue
    }

    console.error(`${PROGRAM}: argumento desconhecido: ${argument}\n`)
    console.error(USAGE)
    process.exit(1)
  }

  return { action: "serve", options }
}

// ── Database target ───────────────────────────────────────────────────────────

interface DbTarget {
  /** Resolved absolute path. */
  path: string
  /** `true` when it came from `--db` (mode is forced to `path`). */
  explicit: boolean
}

function statOrFail(path: string): Stats {
  try {
    return statSync(path)
  } catch {
    fatal(`banco de dados não encontrado: ${path}`)
  }
}

/**
 * Validates a database file: exists, is a regular file, is readable and starts
 * with the SQLite magic bytes. Any failure is a clear stderr message + exit 1.
 */
function assertUsableDatabase(path: string): void {
  const stats = statOrFail(path)
  if (!stats.isFile()) {
    fatal(`o caminho do banco não é um arquivo regular: ${path}`)
  }
  try {
    accessSync(path, constants.R_OK)
  } catch {
    fatal(`sem permissão de leitura no banco de dados: ${path}`)
  }

  const header = Buffer.alloc(16)
  let descriptor: number | undefined
  try {
    descriptor = openSync(path, "r")
    const read = readSync(descriptor, header, 0, 16, 0)
    if (read < SQLITE_MAGIC.length || header.subarray(0, 16).toString("latin1") !== SQLITE_MAGIC) {
      fatal(`o arquivo não é um banco SQLite válido: ${path}`)
    }
  } catch {
    fatal(`não foi possível ler o banco de dados: ${path}`)
  } finally {
    if (descriptor !== undefined) closeSync(descriptor)
  }
}

/** Treats empty environment values as unset (as the MCP CLI does). */
function normalizeEnvironment(): void {
  for (const key of ["TORMENTA20_DB_MODE", "TORMENTA20_DB_PATH"]) {
    const value = process.env[key]
    if (value !== undefined && value.trim().length === 0) delete process.env[key]
  }
}

/**
 * Resolves and validates the database target from `--db` / the environment.
 *
 * `create_on_build` was removed in 2.0.0 (it opened the database writable);
 * the server refuses it up front with the same message as the library (same
 * rule as the MCP server).
 */
function resolveDbTarget(options: CliOptions): DbTarget {
  const mode = process.env["TORMENTA20_DB_MODE"]
  if (mode === "create_on_build") {
    fatal(REMOVED_CREATE_ON_BUILD)
  }

  if (options.db !== undefined) {
    const path = resolve(options.db)
    assertUsableDatabase(path)
    return { path, explicit: true }
  }

  if (mode === "path") {
    const fromEnv = process.env["TORMENTA20_DB_PATH"]
    if (fromEnv === undefined || fromEnv.trim().length === 0) {
      fatal('TORMENTA20_DB_MODE="path" exige TORMENTA20_DB_PATH com o caminho do banco.')
    }
    const path = resolve(fromEnv)
    assertUsableDatabase(path)
    return { path, explicit: false }
  }

  return { path: "", explicit: false }
}

/**
 * Applies the target to the environment **before** anything opens the database.
 *
 * `src/ts/database.ts` only honours `TORMENTA20_DB_PATH` when the mode is
 * `"path"`, so both variables are set together.
 */
function applyDbTarget(target: DbTarget): void {
  if (!target.explicit) return
  process.env["TORMENTA20_DB_MODE"] = "path"
  process.env["TORMENTA20_DB_PATH"] = target.path
}

// ── Startup ───────────────────────────────────────────────────────────────────

interface Library {
  createRestServer: typeof import("./server.js").createRestServer
  database: { dbPath: string; mode: string; disconnect: () => void }
}

/**
 * Loads the library **after** the environment is in place. The database
 * connection is lazy, but importing after `applyDbTarget` removes any ordering
 * doubt (same pattern as `src/ts/mcp/cli.ts`).
 */
async function loadLibrary(): Promise<Library> {
  const root = (await import("../index.js")) as { database: Library["database"] }
  const server = (await import("./server.js")) as { createRestServer: Library["createRestServer"] }
  return { createRestServer: server.createRestServer, database: root.database }
}

async function main(): Promise<void> {
  const { action, options } = parseArguments(process.argv.slice(2))
  const version = readPackageVersion()

  if (action === "help") {
    console.log(USAGE)
    return
  }
  if (action === "version") {
    console.log(version)
    return
  }

  normalizeEnvironment()
  const target = resolveDbTarget(options)
  applyDbTarget(target)

  const library = await loadLibrary()
  const rest = library.createRestServer({
    host: options.host ?? DEFAULT_HOST,
    port: options.port ?? DEFAULT_PORT,
    version,
  })

  let address: RestServerAddress
  try {
    address = await rest.listen()
  } catch (error) {
    fatal(
      `não foi possível escutar em ${options.host ?? DEFAULT_HOST}:${options.port ?? DEFAULT_PORT}: ${
        error instanceof Error ? error.message : String(error)
      }`
    )
  }

  log(
    `escutando em ${address.url} | porta: ${address.port} | banco: ${library.database.dbPath} (modo: ${library.database.mode})`
  )
  log(AVISO_LEGAL)

  let closing = false
  const shutdown = async (signal: string): Promise<void> => {
    if (closing) return
    closing = true
    log(`encerrando (${signal})`)
    try {
      await rest.close()
    } catch (error) {
      log(`falha ao fechar o servidor: ${error instanceof Error ? error.message : String(error)}`)
    }
    try {
      library.database.disconnect()
    } catch {
      // Closing an already-closed connection is not an error worth reporting.
    }
    process.exit(0)
  }

  process.on("SIGINT", () => {
    void shutdown("SIGINT")
  })
  process.on("SIGTERM", () => {
    void shutdown("SIGTERM")
  })
}

main().catch((error: unknown) => {
  console.error(`${PROGRAM}: ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
})
