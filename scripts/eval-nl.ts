#!/usr/bin/env -S npx tsx
/**
 * Camada NL→tool: a pergunta crua, a rota que o motor DEVE tomar e as entidades
 * que a resposta precisa conter.
 *
 * Usage:
 *   tsx scripts/eval-nl.ts                 # relatório PT-BR + agregado
 *   tsx scripts/eval-nl.ts --json          # relatório JSON no stdout
 *   tsx scripts/eval-nl.ts --case <id>     # uma pergunta só
 *   tsx scripts/eval-nl.ts --verbose       # payload completo de cada chamada
 *
 * O conjunto é `eval/cases/nl-eval.json`: as 15 perguntas medidas em (mais 5 do conteúdo novo)
 * `docs/knowledge-query.md` §18.4, guardadas com o texto exato que o usuário
 * digitou. Diferente de `knowledge-eval.json` (que já recebe os argumentos
 * interpretados), aqui cada caso tem TRÊS estágios:
 *
 * - R1 (medição) — a pergunta crua vai para `search_knowledge`, sem
 *   interpretador. É o baseline que a medição de §18.4 registrou. NÃO é gate:
 *   o número se move quando o motor melhora, e fixá-lo tornaria a suíte
 *   frágil. Só é reportado.
 * - R2 (gate) — `expectedCall` é a rota que o motor DEVE tomar. Se as
 *   entidades de `expect.mustInclude` não estiverem na resposta, o processo
 *   sai com código 1.
 * - R3 (cobertura de payload) — para cada entidade esperada, verifica se o
 *   payload traz os campos que a resposta precisa (`expect.payloadFields`).
 *   Ausência é reportada, não reprovada: outra lane está expondo esses campos
 *   e o runner precisa mostrar o buraco sem bloquear o gate de roteamento.
 *
 * Toda chamada usa `callTool(name, args)` de `src/ts/mcp/tools/index.ts` — o
 * mesmo contrato de uma IA, sem SDK, sem MCP e sem SQL.
 */

import { existsSync, readFileSync, statSync } from "node:fs"
import { relative, resolve } from "node:path"
import { pathToFileURL } from "node:url"

import { callTool, type ToolResult } from "../src/ts/mcp/tools/index.js"
import {
  actualIds,
  packageVersion,
  REPO_ROOT,
  resolvePath,
  tokenizePath,
} from "./eval-knowledge.js"

// ── Paths ─────────────────────────────────────────────────────────────────────

export { REPO_ROOT }

export const NL_EVAL_FILE = resolve(REPO_ROOT, "eval/cases/nl-eval.json")

/** Limite da medição literal de §18.4: a mesma consulta, sem interpretador. */
export const R1_LIMIT = 20

// ── Case-set types ────────────────────────────────────────────────────────────

/** One tool call, exactly as an AI host would make it. */
export interface NlCall {
  tool: string
  args: Record<string, unknown>
}

/** What the routed call must return, and which payload fields the answer needs. */
export interface NlExpectations {
  /** `type:id` refs the answer needs (gate). */
  mustInclude: string[]
  /** `type:id` refs that must not appear (gate). */
  mustExclude: string[]
  /**
   * Paths the payload must carry for an answer to be extractable, keyed by
   * `type:id`. Uses the same mini-path syntax as `eval/cases/knowledge-eval.json`
   * (`fields.hit_points`, `fields.progression`, `description`). Reported, not
   * gated.
   */
  payloadFields?: Record<string, string[]>
  /** Why this routing / these entities are the golden. */
  note?: string
}

/** One raw question, the route it should take and the entities it needs. */
export interface NlCase {
  id: string
  source: string
  /** The user text, exactly as measured in §18.4. */
  question: string
  /** The measured cause of the gap (paráfrase, multihop, dado ausente, …). */
  cause?: string
  /** The tool + canonical args the engine SHOULD route this question to. */
  expectedCall: NlCall
  expect: NlExpectations
}

/** The versioned file. */
export interface NlEvalSet {
  version: number
  updatedAt: string
  dataVersion: { package: string; dbFile: string }
  cases: NlCase[]
}

// ── Report types ──────────────────────────────────────────────────────────────

/** One executed tool call, normalised for the report. */
interface ToolRun {
  isError: boolean
  error: string | null
  returnedIds: string[]
  total: number | null
  payload: Record<string, unknown>
}

/** R1 — the raw question through `search_knowledge`, measured only. */
export interface R1Result {
  query: string
  hit: boolean
  matched: string[]
  missing: string[]
  returnedIds: string[]
  total: number | null
  isError: boolean
}

/** R2 — the routed call; this is the gate. */
export interface R2Result {
  tool: string
  args: Record<string, unknown>
  pass: boolean
  matched: string[]
  missing: string[]
  forbidden: string[]
  returnedIds: string[]
  total: number | null
  isError: boolean
  /** PT-BR message when the tool rejected the arguments. */
  error: string | null
}

/** One `payloadFields` check. */
export interface PayloadField {
  ref: string
  path: string
  present: boolean
}

/** R3 — payload coverage; reported, never gated. */
export interface R3Result {
  checked: number
  present: number
  /** `null` when the case declares no payload fields. */
  coverage: number | null
  fields: PayloadField[]
  missing: PayloadField[]
}

/** One evaluated question. */
export interface NlCaseResult {
  id: string
  source: string
  question: string
  cause: string | null
  status: "ok" | "fail"
  r1: R1Result
  r2: R2Result
  r3: R3Result
  payload?: unknown
}

/** Aggregate of a run. R1 is measurement, R2 is the gate, R3 is coverage. */
export interface NlSummary {
  cases: number
  r1Hits: number
  r1Misses: number
  r1HitRate: number | null
  r2Ok: number
  r2Failed: number
  r3Checked: number
  r3Present: number
  r3Coverage: number | null
}

/** Machine-readable report (`--json`). */
export interface NlReport {
  evalSet: { version: number; updatedAt: string; file: string }
  dataVersion: {
    declared: { package: string; dbFile: string }
    package: string
    dbFile: string
    dbModifiedAt: string | null
    matchesDeclared: boolean
  }
  generatedAt: string
  summary: NlSummary
  cases: NlCaseResult[]
  warnings: string[]
}

// ── Loading ───────────────────────────────────────────────────────────────────

/** Reads and parses the versioned question file. */
export function loadNlEvalSet(file = NL_EVAL_FILE): NlEvalSet {
  return JSON.parse(readFileSync(file, "utf8")) as NlEvalSet
}

// ── Tool execution ────────────────────────────────────────────────────────────

function bodyOf(result: ToolResult): Record<string, unknown> {
  const text = result.content[0]?.text ?? ""
  const parsed: unknown = JSON.parse(text)
  if (parsed === null || typeof parsed !== "object") {
    throw new Error("payload da ferramenta não é um objeto JSON")
  }
  return parsed as Record<string, unknown>
}

/** Runs one call and flattens what the three stages need to observe. */
async function runTool(tool: string, args: Record<string, unknown>): Promise<ToolRun> {
  const result = await callTool(tool, args)
  const payload = bodyOf(result)
  const returnedIds = actualIds(payload)
  const total = typeof payload["total"] === "number" ? payload["total"] : null
  return {
    isError: result.isError === true,
    error: typeof payload["message"] === "string" ? payload["message"] : null,
    returnedIds,
    total,
    payload,
  }
}

/** Finds the result (or `get_entity` entity) referenced by `type:id`. */
function resultFor(payload: Record<string, unknown>, ref: string): unknown {
  const candidates: unknown[] = []
  if (Array.isArray(payload["results"])) candidates.push(...payload["results"])
  if (payload["entity"] !== undefined && payload["entity"] !== null) {
    candidates.push(payload["entity"])
  }
  return (
    candidates.find((candidate) => {
      if (candidate === null || typeof candidate !== "object") return false
      const record = candidate as Record<string, unknown>
      return `${String(record["type"])}:${String(record["id"])}` === ref
    }) ?? null
  )
}

// ── One question ──────────────────────────────────────────────────────────────

/**
 * Executes R1 (measurement), R2 (gate) and R3 (payload coverage) for one case.
 *
 * Never throws for a broken expectation: failures live in the result so the CLI
 * and the spec can report them. Genuine I/O/parse errors propagate.
 */
export async function evaluateNlCase(nlCase: NlCase): Promise<NlCaseResult> {
  // R1 — the raw question, no interpreter. Measurement only.
  const raw = await runTool("search_knowledge", {
    query: nlCase.question,
    limit: R1_LIMIT,
  })
  const rawSet = new Set(raw.returnedIds)
  const r1Matched = nlCase.expect.mustInclude.filter((ref) => rawSet.has(ref))
  const r1: R1Result = {
    query: nlCase.question,
    hit: r1Matched.length === nlCase.expect.mustInclude.length,
    matched: r1Matched,
    missing: nlCase.expect.mustInclude.filter((ref) => !rawSet.has(ref)),
    returnedIds: raw.returnedIds,
    total: raw.total,
    isError: raw.isError,
  }

  // R2 — the routed call. This is the gate.
  const routed = await runTool(nlCase.expectedCall.tool, nlCase.expectedCall.args)
  const routedSet = new Set(routed.returnedIds)
  const r2Missing = nlCase.expect.mustInclude.filter((ref) => !routedSet.has(ref))
  const r2Forbidden = nlCase.expect.mustExclude.filter((ref) => routedSet.has(ref))
  const r2: R2Result = {
    tool: nlCase.expectedCall.tool,
    args: nlCase.expectedCall.args,
    pass: r2Missing.length === 0 && r2Forbidden.length === 0 && !routed.isError,
    matched: nlCase.expect.mustInclude.filter((ref) => routedSet.has(ref)),
    missing: r2Missing,
    forbidden: r2Forbidden,
    returnedIds: routed.returnedIds,
    total: routed.total,
    isError: routed.isError,
    error: routed.error,
  }

  // R3 — does the routed payload carry the fields the answer needs?
  const fields: PayloadField[] = []
  for (const [ref, paths] of Object.entries(nlCase.expect.payloadFields ?? {})) {
    const root = resultFor(routed.payload, ref)
    for (const path of paths) {
      const value = root === null ? null : resolvePath(root, tokenizePath(path))
      fields.push({ ref, path, present: value !== null && value !== undefined })
    }
  }
  const present = fields.filter((field) => field.present).length
  const r3: R3Result = {
    checked: fields.length,
    present,
    coverage: fields.length === 0 ? null : present / fields.length,
    fields,
    missing: fields.filter((field) => !field.present),
  }

  return {
    id: nlCase.id,
    source: nlCase.source,
    question: nlCase.question,
    cause: nlCase.cause ?? null,
    status: r2.pass ? "ok" : "fail",
    r1,
    r2,
    r3,
    payload: routed.payload,
  }
}

/** Evaluates a list of questions sequentially (the DB connection is shared). */
export async function evaluateNlCases(cases: readonly NlCase[]): Promise<NlCaseResult[]> {
  const results: NlCaseResult[] = []
  for (const nlCase of cases) results.push(await evaluateNlCase(nlCase))
  return results
}

// ── Aggregate ─────────────────────────────────────────────────────────────────

/** Computes the aggregate over the evaluated questions. */
export function summariseNl(results: readonly NlCaseResult[]): NlSummary {
  const r1Hits = results.filter((result) => result.r1.hit).length
  const r3Checked = results.reduce((sum, result) => sum + result.r3.checked, 0)
  const r3Present = results.reduce((sum, result) => sum + result.r3.present, 0)
  return {
    cases: results.length,
    r1Hits,
    r1Misses: results.length - r1Hits,
    r1HitRate: results.length === 0 ? null : r1Hits / results.length,
    r2Ok: results.filter((result) => result.r2.pass).length,
    r2Failed: results.filter((result) => !result.r2.pass).length,
    r3Checked,
    r3Present,
    r3Coverage: r3Checked === 0 ? null : r3Present / r3Checked,
  }
}

// ── CLI ───────────────────────────────────────────────────────────────────────

interface CliOptions {
  json: boolean
  verbose: boolean
  caseId?: string
  help: boolean
}

const USAGE = `Uso: tsx scripts/eval-nl.ts [opções]

  --json          relatório JSON no stdout (sem cabeçalho humano)
  --case <id>     executa apenas a pergunta informada
  --verbose       imprime o payload completo de cada chamada roteada
  --help          esta mensagem

R1 (pergunta crua → search_knowledge) é medição, não gate.
R2 (expectedCall → mustInclude) é o gate: exit 1 quando falha.
R3 (campos do payload) é cobertura reportada, nunca reprovada.`

function parseCli(argv: string[]): CliOptions {
  const options: CliOptions = { json: false, verbose: false, help: false }

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    switch (arg) {
      case "--json":
        options.json = true
        break
      case "--verbose":
        options.verbose = true
        break
      case "--case": {
        const value = argv[index + 1]
        if (value === undefined || value.startsWith("--")) {
          throw new Error("--case exige um id")
        }
        options.caseId = value
        index += 1
        break
      }
      case "--help":
      case "-h":
        options.help = true
        break
      default:
        throw new Error(`argumento desconhecido: ${arg}`)
    }
  }

  return options
}

let checks = 0
let failures = 0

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

function formatRate(value: number | null): string {
  return value === null ? "—" : `${(value * 100).toFixed(1)}%`
}

function shortList(ids: readonly string[], max = 8): string {
  if (ids.length === 0) return "(nenhum)"
  const head = ids.slice(0, max).join(", ")
  return ids.length > max ? `${head} … (+${ids.length - max})` : head
}

function printCase(result: NlCaseResult, index: number, size: number, verbose: boolean): void {
  const mark = result.status === "ok" ? "✓" : "✗"
  console.log(`\n${mark} [${index + 1}/${size}] ${result.id} — R2 ${result.r2.pass ? "ok" : "FALHOU"}`)
  console.log(`   Pergunta: ${result.question}`)
  console.log(`   Rota esperada: ${result.r2.tool} ${JSON.stringify(result.r2.args)}`)
  console.log(
    `   R1 (pergunta crua → search_knowledge): ${result.r1.hit ? "HIT" : "MISS"} — ${
      result.r1.isError ? "erro de entrada" : `retornou ${shortList(result.r1.returnedIds)}`
    }`
  )
  if (!result.r1.hit) {
    console.log(
      `      faltou na busca crua: ${result.r1.missing.join(", ")}${result.cause ? ` · causa: ${result.cause}` : ""}`
    )
  }
  console.log(
    `   R2 (rota → resposta): ${result.r2.pass ? "ok" : "FALHOU"} — ${
      result.r2.missing.length === 0
        ? "todas as entidades esperadas presentes"
        : `faltou ${result.r2.missing.join(", ")}`
    }`
  )
  if (result.r2.forbidden.length > 0) {
    console.log(`      apareceu o proibido: ${result.r2.forbidden.join(", ")}`)
  }
  console.log(
    `   R3 (payload): ${result.r3.present}/${result.r3.checked} campo(s) — ${formatRate(
      result.r3.coverage
    )}`
  )
  for (const field of result.r3.missing) {
    console.log(`      ausente: ${field.ref}.${field.path}`)
  }
  if (verbose && result.payload !== undefined) {
    console.log("   payload:")
    console.log(JSON.stringify(result.payload, null, 2).replace(/^/gm, "   "))
  }
}

async function main(): Promise<void> {
  let options: CliOptions
  try {
    options = parseCli(process.argv.slice(2))
  } catch (error) {
    console.error(`erro: ${error instanceof Error ? error.message : String(error)}`)
    console.error(USAGE)
    process.exitCode = 1
    return
  }

  if (options.help) {
    console.log(USAGE)
    return
  }

  const set = loadNlEvalSet()
  const dbPath = resolve(REPO_ROOT, set.dataVersion.dbFile)
  const dbModifiedAt = existsSync(dbPath) ? statSync(dbPath).mtime.toISOString() : null
  if (dbModifiedAt === null) {
    console.error(`erro: banco não encontrado em ${dbPath}`)
    console.error("Rode `npm run seed` (ou `bundle exec rake build_db`) antes da avaliação.")
    process.exitCode = 1
    return
  }

  let selected = set.cases
  if (options.caseId !== undefined) {
    selected = selected.filter((nlCase) => nlCase.id === options.caseId)
    if (selected.length === 0) {
      console.error(`erro: pergunta não encontrada: ${options.caseId}`)
      process.exitCode = 1
      return
    }
  }

  const results = await evaluateNlCases(selected)
  const summary = summariseNl(results)
  const version = packageVersion()
  const warnings: string[] = []
  if (version !== set.dataVersion.package) {
    warnings.push(
      `versão do pacote (${version}) difere da declarada no conjunto (${set.dataVersion.package}); atualize "dataVersion.package"`
    )
  }

  if (options.json) {
    const report: NlReport = {
      evalSet: {
        version: set.version,
        updatedAt: set.updatedAt,
        file: relative(REPO_ROOT, NL_EVAL_FILE),
      },
      dataVersion: {
        declared: set.dataVersion,
        package: version,
        dbFile: set.dataVersion.dbFile,
        dbModifiedAt,
        matchesDeclared: version === set.dataVersion.package,
      },
      generatedAt: new Date().toISOString(),
      summary,
      cases: options.verbose
        ? results.map((result) => ({ ...result, payload: JSON.parse(JSON.stringify(result.payload)) }))
        : results.map((result) => {
            const copy = { ...result }
            delete copy.payload
            return copy
          }),
      warnings,
    }
    console.log(JSON.stringify(report, null, 2))
    if (summary.r2Failed > 0) process.exitCode = 1
    return
  }

  header("Camada NL→tool — pergunta crua, rota esperada e entidades necessárias")
  console.log(
    `  Conjunto: ${relative(REPO_ROOT, NL_EVAL_FILE)} · versão ${set.version} · atualizado em ${set.updatedAt}`
  )
  console.log(`  Banco: ${set.dataVersion.dbFile} · modificado em ${dbModifiedAt}`)
  console.log(`  Perguntas executadas: ${summary.cases}`)
  for (const warning of warnings) console.log(`  ⚠ ${warning}`)
  console.log(
    "  R1 = medição (pergunta crua, sem interpretador) · R2 = gate (rota esperada) · R3 = cobertura do payload"
  )

  if (results.length === 0) {
    console.log("\n  Nenhuma pergunta casa com o filtro informado.")
    return
  }

  results.forEach((result, index) => {
    printCase(result, index, results.length, options.verbose)
  })

  header("Agregado")

  // R1 is intentionally not asserted to a fixed number: the baseline moves as
  // the engine gains tokenization, synonyms and routing. Only execution is gated.
  console.log(
    `  R1 (medição, sem interpretador): ${summary.r1Hits}/${summary.cases} (${formatRate(
      summary.r1HitRate
    )})`
  )
  if (summary.r1Misses > 0) {
    console.log("  Perguntas ainda fora da busca crua:")
    for (const result of results.filter((item) => !item.r1.hit)) {
      console.log(
        `    · ${result.id} — faltou ${result.r1.missing.join(", ")}${result.cause ? ` · causa: ${result.cause}` : ""}`
      )
    }
  }

  console.log(`  R2 (gate): ${summary.r2Ok}/${summary.cases} ok · ${summary.r2Failed} falha(s)`)
  for (const result of results.filter((item) => !item.r2.pass)) {
    const reasons: string[] = []
    if (result.r2.isError) reasons.push(`isError${result.r2.error ? `: ${result.r2.error}` : ""}`)
    if (result.r2.missing.length > 0) reasons.push(`faltou ${result.r2.missing.join(", ")}`)
    if (result.r2.forbidden.length > 0) reasons.push(`proibido ${result.r2.forbidden.join(", ")}`)
    console.log(`    · ${result.id} — ${reasons.join(" · ")}`)
  }

  console.log(
    `  R3 (payload): ${summary.r3Present}/${summary.r3Checked} campo(s) (${formatRate(
      summary.r3Coverage
    )}) — cobertura, não gate`
  )
  for (const result of results.filter((item) => item.r3.missing.length > 0)) {
    console.log(
      `    · ${result.id} — ausente: ${result.r3.missing
        .map((field) => `${field.ref}.${field.path}`)
        .join(", ")}`
    )
  }

  header("Verificações")
  check(
    "todas as perguntas executaram",
    results.length === selected.length && results.every((result) => result.r1.query.length > 0),
    `${results.length} pergunta(s)`
  )
  check(
    "R2 — a rota esperada devolve as entidades necessárias",
    summary.r2Failed === 0,
    `${summary.r2Ok}/${summary.cases}`
  )

  note("R1 não é afirmado a um número fixo: o baseline muda quando o motor melhora.")
  note("R3 não reprova: ausência de campo é reportada para a lane que expõe o payload.")
  console.log(
    `\n  Resultado: ${
      failures === 0 ? "OK (exit 0)" : `FALHOU (${failures} verificação(ões), exit 1)`
    } · ${checks} verificação(ões)`
  )

  if (failures > 0) process.exitCode = 1
}

const isMain =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href

if (isMain) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.stack ?? error.message : String(error))
    process.exitCode = 1
  })
}
