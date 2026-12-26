#!/usr/bin/env node
/**
 * `tanna-toh-mcp` — the stdio entry point of the Tormenta20 MCP server.
 *
 * Usage:
 *   tanna-toh-mcp                 # serves the database bundled with the package
 *   tanna-toh-mcp --db <path>     # serves another copy of the database
 *   tanna-toh-mcp --help
 *   tanna-toh-mcp --version
 *
 * **stdout belongs to the protocol.** `serveStdio` owns it and serializes
 * JSON-RPC there; every log, warning and error goes to stderr (SPEC §7).
 *
 * The database path is validated here, before the first query: it must exist,
 * be a readable regular file and carry the SQLite magic bytes. The client never
 * supplies it — the path comes from this CLI or from the host's `env` block
 * (SPEC §7 "não permitir que o cliente forneça ... caminhos de arquivos").
 */

import { accessSync, closeSync, constants, openSync, readFileSync, readSync, statSync } from "node:fs"
import type { Stats } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
// Only a string constant: database.ts reads the environment lazily, so this
// static import does not open the database before the CLI configures it.
import { REMOVED_CREATE_ON_BUILD } from "../database.js"
// Only a string constant (no dependencies): the attribution logged at startup.
import { AVISO_LEGAL } from "../aviso-legal.js"

const PROGRAM = "tanna-toh-mcp"

/** First 16 bytes of every SQLite 3 database file. */
const SQLITE_MAGIC = "SQLite format 3\u0000"

const USAGE = `Uso: ${PROGRAM} [opções]

Servidor MCP (stdio) da base de conhecimento de Tormenta20.

Opções:
  --db <caminho>   Usa outro arquivo SQLite em vez do banco distribuído com o pacote.
  -h, --help       Mostra esta ajuda.
  -V, --version    Mostra a versão do pacote.

Variáveis de ambiente:
  TORMENTA20_DB_MODE   "built_in" (padrão) ou "path" (somente leitura).
  TORMENTA20_DB_PATH   Caminho do banco quando o modo é "path".

O servidor é somente leitura: nada é escrito no banco.

Projeto de fã não oficial. Conteúdo de Tormenta20 © Jambô Editora, todos os
direitos reservados; compre os livros em https://jamboeditora.com.br.`

/** Logs to stderr — never to stdout, which carries only JSON-RPC messages. */
function log(message: string): void {
  console.error(`[${PROGRAM}] ${message}`)
}

/** Prints a fatal error to stderr and exits non-zero (never a stack trace). */
function fatal(message: string): never {
  console.error(`${PROGRAM}: ${message}`)
  process.exit(1)
}

// ── Package metadata ──────────────────────────────────────────────────────────

interface PackageInfo {
  version: string
  /** Absolute path of the `package.json` that declared the package. */
  path: string
}

/**
 * Reads the package `version` (and the `package.json` path, used for the
 * staleness warning) by walking up from this file.
 *
 * Works both from `src/ts/mcp/cli.ts` (tsx) and from `dist/mcp/cli.js`: the
 * first `package.json` named `biblioteca-de-tanna-toh` wins, and a published package always
 * ships one at its root.
 */
function readPackageInfo(): PackageInfo {
  let directory = dirname(fileURLToPath(import.meta.url))
  for (let depth = 0; depth < 6; depth += 1) {
    const candidate = join(directory, "package.json")
    try {
      const parsed = JSON.parse(readFileSync(candidate, "utf8")) as {
        name?: unknown
        version?: unknown
      }
      if (parsed.name === "biblioteca-de-tanna-toh" && typeof parsed.version === "string") {
        return { version: parsed.version, path: candidate }
      }
    } catch {
      // Not a readable/inspectable package.json here — keep walking up.
    }
    const parent = dirname(directory)
    if (parent === directory) break
    directory = parent
  }
  return { version: "0.0.0", path: join(dirname(fileURLToPath(import.meta.url)), "package.json") }
}

// ── Arguments ─────────────────────────────────────────────────────────────────

interface CliOptions {
  db?: string
}

interface ParsedArguments {
  action: "serve" | "help" | "version"
  options: CliOptions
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

/**
 * Validates a database file: exists, is a regular file, is readable and starts
 * with the SQLite magic bytes. Any failure is a clear stderr message + exit 1.
 */
function statOrFail(path: string): Stats {
  try {
    return statSync(path)
  } catch {
    fatal(`banco de dados não encontrado: ${path}`)
  }
}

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

/**
 * Treats empty environment values as unset.
 *
 * Hosts commonly forward every variable in their `env` block with an empty
 * string; `database.mode` does a nullish check, so `TORMENTA20_DB_MODE=""`
 * would become a bogus mode instead of the default `built_in`.
 */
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
 * the server refuses it up front with the same message as the library.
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

// ── Startup ───────────────────────────────────────────────────────────────────

/** ISO timestamp used in the staleness warning. */
function isoDate(mtimeMs: number): string {
  return new Date(mtimeMs).toISOString()
}

/**
 * Applies the target to the environment **before** anything opens the database.
 *
 * `src/ts/database.ts` resolves the default path relative to the package root
 * and only honours `TORMENTA20_DB_PATH` when the mode is `"path"`, so both
 * variables must be set together.
 */
function applyDbTarget(target: DbTarget): void {
  if (!target.explicit) return
  process.env["TORMENTA20_DB_MODE"] = "path"
  process.env["TORMENTA20_DB_PATH"] = target.path
}

interface Library {
  createMcpServer: (options?: { version?: string }) => unknown
  database: { dbPath: string; mode: string; disconnect: () => void }
}

/**
 * Loads the library **after** the environment is in place.
 *
 * The database connection is lazy (opened on the first query); importing these
 * modules only defines classes, but doing it after `applyDbTarget` removes any
 * ordering doubt.
 */
async function loadLibrary(): Promise<Library> {
  const root = (await import("../index.js")) as {
    database: Library["database"]
  }
  const server = (await import("./server.js")) as { createMcpServer: Library["createMcpServer"] }
  return { createMcpServer: server.createMcpServer, database: root.database }
}

/** One-line startup report plus the staleness warning (stderr only). */
function reportStartup(info: PackageInfo, library: Library): void {
  log(`biblioteca-de-tanna-toh ${info.version} | banco: ${library.database.dbPath} (modo: ${library.database.mode})`)
  log(AVISO_LEGAL)

  try {
    const dbMtime = statSync(library.database.dbPath).mtimeMs
    const packageMtime = statSync(info.path).mtimeMs
    if (dbMtime < packageMtime) {
      log(
        `aviso: o banco (${isoDate(dbMtime)}) é mais antigo que o pacote (${isoDate(packageMtime)}); os dados podem estar desatualizados até o cliente reiniciar o servidor.`
      )
    }
  } catch {
    // A missing stat is not worth failing the server over: the query path will
    // surface a real problem with its own message.
  }
}

async function main(): Promise<void> {
  const { action, options } = parseArguments(process.argv.slice(2))
  const info = readPackageInfo()

  if (action === "help") {
    console.log(USAGE)
    return
  }
  if (action === "version") {
    console.log(info.version)
    return
  }

  normalizeEnvironment()
  const target = resolveDbTarget(options)
  applyDbTarget(target)

  // The peer is optional for the data library, so a missing SDK is a real
  // possibility: fail with instructions instead of a module-resolution stack.
  let serveStdio: (factory: () => unknown) => { close: () => Promise<void> }
  try {
    const stdio = (await import("@modelcontextprotocol/server/stdio")) as {
      serveStdio: typeof serveStdio
    }
    serveStdio = stdio.serveStdio
  } catch {
    fatal(
      'o pacote "@modelcontextprotocol/server" não está instalado. Instale-o para usar o servidor MCP: npm i @modelcontextprotocol/server'
    )
  }

  const library = await loadLibrary()
  reportStartup(info, library)

  const handle = serveStdio(() => library.createMcpServer({ version: info.version }))

  let closing = false
  const shutdown = async (signal: string): Promise<void> => {
    if (closing) return
    closing = true
    log(`encerrando (${signal})`)
    try {
      await handle.close()
    } catch (error) {
      log(`falha ao fechar o transporte: ${error instanceof Error ? error.message : String(error)}`)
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
