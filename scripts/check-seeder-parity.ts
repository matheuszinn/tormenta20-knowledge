#!/usr/bin/env -S npx tsx
/**
 * Paridade entre os dois seeders — `src/ts/seeder.ts` (TS/npm) × `bin/build_db` (Ruby/gem).
 *
 * Uso:
 *   tsx scripts/check-seeder-parity.ts            # constrói os dois bancos e compara
 *   tsx scripts/check-seeder-parity.ts --verbose  # mostra até 5 exemplos por tabela
 *
 * O JSON em `src/json/**` é a fonte da verdade e os dois seeders escrevem o
 * mesmo banco a partir dele (AGENTS.md, gotcha #4). Este script prova isso de
 * forma executável: constrói um banco com cada seeder em um caminho temporário,
 * compara **todas** as linhas de **todas** as tabelas e falha (exit 1) na
 * primeira divergência.
 *
 * Regras da comparação:
 * - `created_at`/`updated_at` são ignorados (timestamp de build);
 * - `sqlite_sequence` e as views são ignoradas;
 * - colunas JSON são comparadas semanticamente (parse + deep-compare com
 *   chaves ordenadas), porque a ordem das chaves pode diferir entre seeders;
 * - `null`, `[]`, `0` e `""` são valores DIFERENTES — nada é normalizado.
 *
 * Sai 0 somente quando os dois bancos concordam em todas as linhas.
 */

import Database from "better-sqlite3"
import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync, existsSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"

// ── Helpers ───────────────────────────────────────────────────────────────────

let failures = 0
let checks = 0

const REPO_ROOT = resolve(import.meta.dirname, "..")
const IGNORED_COLUMNS = new Set(["created_at", "updated_at"])
const IGNORED_TABLES = new Set(["sqlite_sequence"])
/**
 * Chaves surrogate: `indice_remissivo.id` é um AUTOINCREMENT que só reflete a
 * ordem de inserção (cada seeder registra o índice em uma ordem diferente). A
 * tabela é comparada pela sua chave única real (livro_id, termo, pagina); todas
 * as outras colunas, inclusive `tabela` e `registro_id`, são comparadas.
 */
const SURROGATE_COLUMNS: Record<string, Set<string>> = {
  indice_remissivo: new Set(["id"]),
}
const VERBOSE = process.argv.includes("--verbose")

function header(title: string): void {
  console.log("\n" + "─".repeat(78))
  console.log(`  ${title}`)
  console.log("─".repeat(78))
}

function check(label: string, condition: boolean, detail = ""): void {
  checks += 1
  if (condition) {
    console.log(`  ✓ ${label}${detail ? ` — ${detail}` : ""}`)
  } else {
    failures += 1
    console.log(`  ✗ ${label}${detail ? ` — ${detail}` : ""}`)
  }
}

function note(text: string): void {
  console.log(`  Nota: ${text}`)
}

/** Corta valores longos para manter a saída legível. */
function truncate(value: string, max = 90): string {
  const flat = value.replace(/\s+/g, " ")
  return flat.length > max ? `${flat.slice(0, max)}…` : flat
}

/** Forma canônica de um valor vindo do SQLite (para comparar/diferenciar). */
function render(value: unknown): string {
  if (value === null || value === undefined) return "null"
  if (typeof value === "string") return JSON.stringify(value)
  return String(value)
}

/** Ordena chaves de objetos recursivamente para comparação semântica de JSON. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical)
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = canonical((value as Record<string, unknown>)[key])
    }
    return out
  }
  return value
}

/** `true` quando as duas representações JSON são semanticamente iguais. */
function sameJson(a: unknown, b: unknown): boolean {
  if (typeof a !== "string" || typeof b !== "string") return a === b
  let parsedA: unknown
  let parsedB: unknown
  try {
    parsedA = JSON.parse(a)
    parsedB = JSON.parse(b)
  } catch {
    // Não é JSON válido: compare o texto cru.
    return a === b
  }
  return JSON.stringify(canonical(parsedA)) === JSON.stringify(canonical(parsedB))
}

// ── Build ─────────────────────────────────────────────────────────────────────

interface BuildResult {
  label: string
  path: string
  code: number
  output: string
}

/** Roda um build com `TORMENTA20_DB_PATH` apontando para o arquivo temporário. */
function build(label: string, command: string, args: string[], path: string): BuildResult {
  const env = { ...process.env, TORMENTA20_DB_PATH: path }
  // Um banco pré-existente no caminho faria o Ruby apagá-lo e o TS herdá-lo
  // (o TS usa CREATE TABLE IF NOT EXISTS); comece sempre do zero.
  rmSync(path, { force: true })
  rmSync(`${path}-wal`, { force: true })
  rmSync(`${path}-shm`, { force: true })

  const result = spawnSync(command, args, {
    cwd: REPO_ROOT,
    env,
    encoding: "utf8",
    timeout: 600_000,
  })
  return {
    label,
    path,
    code: result.status ?? 1,
    output: `${result.stdout ?? ""}${result.stderr ?? ""}`,
  }
}

// ── Comparação ────────────────────────────────────────────────────────────────

interface TableReport {
  table: string
  rows: number
  differing: number
  examples: string[]
}

/** Chave natural de uma linha: `id` (PK) ou, nos metadados sem `id`, o trio único. */
function rowKey(table: string, row: Record<string, unknown>): string {
  if (table === "indice_remissivo") {
    return `${row.livro_id}\u0000${row.termo}\u0000${row.pagina}`
  }
  if (table === "revisao_bonus") {
    return `${row.alvo}\u0000${row.tabela}\u0000${row.registro_id}`
  }
  return String(row.id)
}

function tableNames(db: Database.Database): string[] {
  const rows = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all() as Array<{ name: string }>
  return rows.map((row) => row.name).filter((name) => !IGNORED_TABLES.has(name))
}

function columnInfo(db: Database.Database, table: string): Array<{ name: string; type: string }> {
  const ignored = SURROGATE_COLUMNS[table] ?? new Set<string>()
  return (db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string; type: string }>).filter(
    (column) => !IGNORED_COLUMNS.has(column.name) && !ignored.has(column.name),
  )
}

function compareTable(
  table: string,
  tsDb: Database.Database,
  rubyDb: Database.Database,
): TableReport {
  const tsColumns = columnInfo(tsDb, table)
  const rubyColumns = columnInfo(rubyDb, table)
  const jsonColumns = new Set(
    rubyColumns.filter((column) => column.type.toUpperCase() === "JSON").map((column) => column.name),
  )

  const columnNames = rubyColumns.map((column) => column.name)
  const select = `SELECT ${columnNames.join(", ")} FROM ${table}`
  const tsRows = tsDb.prepare(select).all() as Array<Record<string, unknown>>
  const rubyRows = rubyDb.prepare(select).all() as Array<Record<string, unknown>>

  const examples: string[] = []
  let differing = 0

  const tsByKey = new Map<string, Record<string, unknown>>()
  for (const row of tsRows) tsByKey.set(rowKey(table, row), row)
  const rubyByKey = new Map<string, Record<string, unknown>>()
  for (const row of rubyRows) rubyByKey.set(rowKey(table, row), row)

  const keys = [...rubyByKey.keys()]
  for (const missing of [...tsByKey.keys()].filter((key) => !rubyByKey.has(key))) keys.push(missing)

  for (const key of keys) {
    const tsRow = tsByKey.get(key)
    const rubyRow = rubyByKey.get(key)
    const problems: string[] = []

    if (!tsRow) problems.push(`linha ausente no TS (só no Ruby): ${truncate(key, 60)}`)
    else if (!rubyRow) problems.push(`linha ausente no Ruby (só no TS): ${truncate(key, 60)}`)

    if (tsRow && rubyRow) {
      for (const column of columnNames) {
        const tsValue = tsRow[column]
        const rubyValue = rubyRow[column]
        const equal = jsonColumns.has(column) ? sameJson(tsValue, rubyValue) : tsValue === rubyValue
        if (!equal) {
          const id = truncate(key, 45)
          problems.push(
            `id=${id} coluna=${column}: TS=${truncate(render(tsValue))} × Ruby=${truncate(render(rubyValue))}`,
          )
        }
      }
    }

    if (problems.length > 0) {
      differing += 1
      const limit = VERBOSE ? 5 : 1
      if (examples.length < limit) examples.push(problems[0] + (problems.length > 1 ? ` (+${problems.length - 1} coluna(s))` : ""))
    }
  }

  // Colunas que existem em um schema e não no outro também são divergência.
  const tsColumnNames = new Set(tsColumns.map((column) => column.name))
  const rubyColumnNames = new Set(rubyColumns.map((column) => column.name))
  const schemaDiff = [
    ...[...tsColumnNames].filter((name) => !rubyColumnNames.has(name)).map((name) => `${name} (só no TS)`),
    ...[...rubyColumnNames].filter((name) => !tsColumnNames.has(name)).map((name) => `${name} (só no Ruby)`),
  ]
  if (schemaDiff.length > 0) {
    differing += 1
    examples.push(`schema: colunas divergentes — ${schemaDiff.join(", ")}`)
  }

  return { table, rows: rubyRows.length, differing, examples }
}

// ── Main ──────────────────────────────────────────────────────────────────────

function main(): number {
  console.log("\n" + "═".repeat(78))
  console.log("  Paridade entre os seeders — TS (`src/ts/seeder.ts`) × Ruby (`bin/build_db`)")
  console.log("═".repeat(78))

  const tempDir = mkdtempSync(join(tmpdir(), "t20-parity-"))
  const tsPath = join(tempDir, "ts.sqlite3")
  const rubyPath = join(tempDir, "ruby.sqlite3")

  try {
    header("1. Construção dos dois bancos (caminhos temporários)")
    console.log(`  tmp: ${tempDir}`)

    const tsBuild = build("TS", process.execPath, ["--import", "tsx", "src/ts/seeder.ts"], tsPath)
    check("o seeder TS construiu o banco", tsBuild.code === 0 && existsSync(tsPath), `exit=${tsBuild.code}`)

    const rubyBuild = build("Ruby", "bundle", ["exec", "ruby", "bin/build_db"], rubyPath)
    check(
      "o seeder Ruby construiu o banco",
      rubyBuild.code === 0 && existsSync(rubyPath),
      `exit=${rubyBuild.code}`,
    )

    if (tsBuild.code !== 0 || rubyBuild.code !== 0) {
      console.log("\n  saída do seeder TS:")
      console.log(tsBuild.output.trim().split("\n").slice(-15).map((line) => `    ${line}`).join("\n"))
      console.log("\n  saída do seeder Ruby:")
      console.log(rubyBuild.output.trim().split("\n").slice(-15).map((line) => `    ${line}`).join("\n"))
      return 1
    }

    header("2. Comparação linha a linha, coluna a coluna")
    const tsDb = new Database(tsPath, { readonly: true })
    const rubyDb = new Database(rubyPath, { readonly: true })

    let report: TableReport[] = []
    try {
      const tsTables = tableNames(tsDb)
      const rubyTables = tableNames(rubyDb)
      check(
        "as duas bases têm o mesmo conjunto de tabelas",
        JSON.stringify(tsTables) === JSON.stringify(rubyTables),
        `${rubyTables.length} tabelas`,
      )
      report = rubyTables.map((table) => compareTable(table, tsDb, rubyDb))
    } finally {
      tsDb.close()
      rubyDb.close()
    }

    const nameWidth = Math.max(...report.map((entry) => entry.table.length), 5)
    console.log(`  ${"tabela".padEnd(nameWidth)}  linhas  divergentes`)
    console.log(`  ${"─".repeat(nameWidth)}  ──────  ──────────`)
    for (const entry of report) {
      const flag = entry.differing === 0 ? "✓" : "✗"
      console.log(
        `  ${entry.table.padEnd(nameWidth)}  ${String(entry.rows).padStart(6)}  ${String(entry.differing).padStart(10)}  ${flag}`,
      )
    }

    const withDiffs = report.filter((entry) => entry.differing > 0)
    if (withDiffs.length > 0) {
      console.log("")
      for (const entry of withDiffs) {
        for (const example of entry.examples) {
          console.log(`  ✗ ${entry.table}: ${example}`)
        }
      }
      if (!VERBOSE) note("use --verbose para ver até 5 exemplos por tabela")
    }

    header("3. Resultado")
    const totalRows = report.reduce((sum, entry) => sum + entry.rows, 0)
    const totalDiffs = report.reduce((sum, entry) => sum + entry.differing, 0)
    check(
      "nenhuma linha divergente em nenhuma tabela",
      totalDiffs === 0,
      `${totalRows} linhas em ${report.length} tabelas, ${totalDiffs} divergente(s)`,
    )
    note("created_at/updated_at e sqlite_sequence são ignorados; null, [], 0 e \"\" são valores distintos")
    note("indice_remissivo.id é AUTOINCREMENT (ordem de inserção): comparado por (livro_id, termo, pagina)")

    return failures === 0 ? 0 : 1
  } finally {
    rmSync(tempDir, { recursive: true, force: true })
  }
}

try {
  const code = main()
  console.log("\n" + "═".repeat(78))
  console.log(code === 0 ? "  ✓ Paridade confirmada: os dois seeders produzem o mesmo banco." : "  ✗ Paridade quebrada.")
  console.log("═".repeat(78) + "\n")
  process.exitCode = code
} catch (error) {
  failures += 1
  console.error("\n✗ Exceção inesperada durante a verificação de paridade:")
  console.error(error instanceof Error ? error.stack ?? error.message : String(error))
  process.exitCode = 1
}
