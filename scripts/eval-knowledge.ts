#!/usr/bin/env -S npx tsx
/**
 * Versioned evaluation set for the Knowledge Engine (SPEC §11/Etapa 6, §12).
 *
 * Usage:
 *   tsx scripts/eval-knowledge.ts                       # todos os casos + agregado
 *   tsx scripts/eval-knowledge.ts --json                # relatório JSON no stdout
 *   tsx scripts/eval-knowledge.ts --case <id>           # um caso só
 *   tsx scripts/eval-knowledge.ts --only-pending        # casos ainda não revisados
 *   tsx scripts/eval-knowledge.ts --only-reviewed       # casos já revisados
 *   tsx scripts/eval-knowledge.ts --verbose             # payload completo de cada chamada
 *
 * O conjunto é `eval/cases/knowledge-eval.json` (dado versionado, não código) e
 * cada caso chama EXATAMENTE o contrato que uma IA usa: `callTool(name, args)`
 * de `src/ts/mcp/tools/index.ts`. Nenhum helper interno é chamado para montar a
 * resposta — só o caso de paridade compara, de propósito, `callTool` com
 * `Knowledge.*` (SPEC §13).
 *
 * Métricas:
 * - recall = |mustInclude ∩ retornados| / |mustInclude| (vacuamente 1 quando a
 *   lista é vazia);
 * - precisão SÓ existe quando `exhaustive: true` (o conjunto esperado enumera
 *   TODOS os resultados corretos). Fora disso, os ids a mais são listados como
 *   `extras` para revisão humana e a precisão é `null`;
 * - `status: "fail"` se qualquer expectativa quebrar; nesse caso o processo
 *   termina com código 1.
 *
 * Saída: 0 quando todos os casos executados passam; 1 quando algum falha, quando
 * o banco não existe, quando um `--case` não casa ou quando um argumento é
 * inválido. Nada aqui substitui o gate humano: um caso só vira gate de release
 * depois que `reviewed` vira `true` (ver `eval/README.md`).
 */

import { existsSync, readFileSync, statSync } from "node:fs"
import { relative, resolve } from "node:path"
import { pathToFileURL } from "node:url"

import { Knowledge } from "../src/ts/index.js"
import { callTool, type ToolResult } from "../src/ts/mcp/tools/index.js"

// ── Paths ─────────────────────────────────────────────────────────────────────

export const REPO_ROOT = resolve(import.meta.dirname, "..")
export const EVAL_FILE = resolve(REPO_ROOT, "eval/cases/knowledge-eval.json")

// ── Case-set types ────────────────────────────────────────────────────────────

/** Functions a parity case may compare against the tool answer. */
export type ParityFn = "searchKnowledge" | "getEntity" | "searchEffects" | "searchRules"

/** One tool call, exactly as an AI host would make it. */
export interface EvalCall {
  tool: string
  args: Record<string, unknown>
}

/**
 * What a case asserts.
 *
 * `isError`/`messageIncludes` are the extension needed for the error contract
 * (SPEC §7: invalid input is `isError`, never a stack trace); every other field
 * is the schema of the entregável.
 */
export interface EvalExpectations {
  /** `type:id` refs that must be present. */
  mustInclude: string[]
  /** `type:id` refs that must be absent. */
  mustExclude: string[]
  /** `true` only when the expected set enumerates ALL correct results. */
  exhaustive: boolean
  /** Minimum number of returned results (0 for empty/error cases). */
  minCount: number
  /** Path → expected value, relative to the payload or to a `type:id` result. */
  fields?: Record<string, unknown>
  /** `true` when the call must fail as invalid input. */
  isError?: boolean
  /** Substrings that must appear in the PT-BR error message. */
  messageIncludes?: string[]
}

/** One question, one call, one expected outcome. */
export interface EvalCase {
  id: string
  source: string
  question: string
  /** Flipped by the MAINTAINER, never by the automation. */
  reviewed: boolean
  call: EvalCall
  expect: EvalExpectations
  /** Optional "same core" check: re-run the same args through `Knowledge.*`. */
  parity?: { fn: ParityFn }
  notes?: string
}

/** The versioned file. */
export interface EvalSet {
  version: number
  updatedAt: string
  dataVersion: { package: string; dbFile: string }
  cases: EvalCase[]
}

// ── Report types ──────────────────────────────────────────────────────────────

/** Result of one parity comparison. */
export interface ParityResult {
  fn: ParityFn
  status: "ok" | "fail"
  detail?: string
}

/** One evaluated case. */
export interface CaseResult {
  id: string
  source: string
  question: string
  reviewed: boolean
  tool: string
  args: Record<string, unknown>
  status: "ok" | "fail"
  /** `isError` of the tool result (not the expectation). */
  isError: boolean
  returnedIds: string[]
  missing: string[]
  forbidden: string[]
  extras: string[]
  recall: number
  precision: number | null
  total: number | null
  checks: number
  failures: string[]
  parity?: ParityResult
  payload?: unknown
}

/** Aggregate metrics of an evaluation run. */
export interface EvalSummary {
  cases: number
  ok: number
  failed: number
  reviewed: string[]
  pending: string[]
  meanRecall: number | null
  meanPrecision: number | null
  precisionCases: string[]
}

/** Machine-readable report (`--json`). */
export interface EvalReport {
  evalSet: { version: number; updatedAt: string; file: string }
  dataVersion: {
    declared: { package: string; dbFile: string }
    package: string
    dbFile: string
    dbModifiedAt: string | null
    matchesDeclared: boolean
  }
  generatedAt: string
  summary: EvalSummary
  cases: CaseResult[]
  warnings: string[]
}

// ── Loading ───────────────────────────────────────────────────────────────────

/** Reads and parses the versioned case file. */
export function loadEvalSet(file = EVAL_FILE): EvalSet {
  const raw = JSON.parse(readFileSync(file, "utf8")) as EvalSet
  return raw
}

/** Package version declared by `package.json`. */
export function packageVersion(): string {
  const pkg = JSON.parse(readFileSync(resolve(REPO_ROOT, "package.json"), "utf8")) as {
    version: string
  }
  return pkg.version
}

// ── Mini-path resolution ──────────────────────────────────────────────────────

type PathToken = string | number | "*"

/** Splits `sources[0].page` / `effectEvidence[*].value` into tokens. */
export function tokenizePath(path: string): PathToken[] {
  const raw = path.match(/[^.[\]]+|\[\d+\]|\[\*\]/g) ?? []
  return raw.map((token) => {
    if (token === "[*]") return "*"
    if (/^\[\d+\]$/.test(token)) return Number(token.slice(1, -1))
    return token
  })
}

/**
 * Resolves a mini-path. Missing values and out-of-range indexes become `null`
 * (a `null` expectation therefore means "campo ausente"); `[*]` projects over
 * an array.
 */
export function resolvePath(value: unknown, tokens: PathToken[], index = 0): unknown {
  if (index >= tokens.length) return value === undefined ? null : value
  if (value === null || value === undefined) return null

  const token = tokens[index]
  if (token === "*") {
    if (!Array.isArray(value)) return null
    return value.map((item) => resolvePath(item, tokens, index + 1))
  }
  if (typeof token === "number") {
    if (!Array.isArray(value)) return null
    return resolvePath(value[token], tokens, index + 1)
  }
  if (typeof value !== "object" || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  return resolvePath(record[token], tokens, index + 1)
}

function comparable(value: unknown): unknown {
  if (value === undefined) return null
  if (Array.isArray(value)) return value.map(comparable)
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {}
    for (const [key, nested] of Object.entries(value)) out[key] = comparable(nested)
    return out
  }
  return value
}

/** Key-order-insensitive deep comparison, printed consistently in failures. */
export function stableJson(value: unknown): string {
  const normalized = comparable(value)
  if (Array.isArray(normalized)) return `[${normalized.map(stableJson).join(",")}]`
  if (normalized !== null && typeof normalized === "object") {
    const entries = Object.entries(normalized as Record<string, unknown>).sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0
    )
    return `{${entries.map(([key, nested]) => `${JSON.stringify(key)}:${stableJson(nested)}`).join(",")}}`
  }
  return JSON.stringify(normalized)
}

export function sameJson(a: unknown, b: unknown): boolean {
  return stableJson(a) === stableJson(b)
}

// ── Payload helpers ───────────────────────────────────────────────────────────

function bodyOf(result: ToolResult): Record<string, unknown> {
  const text = result.content[0]?.text ?? ""
  const parsed: unknown = JSON.parse(text)
  if (parsed === null || typeof parsed !== "object") {
    throw new Error("payload da ferramenta não é um objeto JSON")
  }
  return parsed as Record<string, unknown>
}

/** `type:id` refs actually returned by the payload. */
export function actualIds(payload: Record<string, unknown>): string[] {
  const results = payload["results"]
  if (Array.isArray(results)) {
    return results.map((item) => {
      const record = item as Record<string, unknown>
      return `${String(record["type"])}:${String(record["id"])}`
    })
  }
  const entity = payload["entity"]
  if (payload["found"] === true && entity !== null && typeof entity === "object") {
    const record = entity as Record<string, unknown>
    return [`${String(record["type"])}:${String(record["id"])}`]
  }
  return []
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

/** Looks like a stack trace or a leaked source path. */
export function looksLikeStack(text: string): boolean {
  return /^\s*at\s/m.test(text) || text.includes(".ts:") || text.includes(".js:")
}

// ── Paridade ──────────────────────────────────────────────────────────────────

interface ProjectedResult {
  id: string
  matchedBy: unknown
  sources: Array<[string | null, number | null]>
}

function projectResults(results: ReadonlyArray<Record<string, unknown>>): ProjectedResult[] {
  return results.map((result) => {
    const sources = Array.isArray(result["sources"]) ? result["sources"] : []
    return {
      id: `${String(result["type"])}:${String(result["id"])}`,
      matchedBy: result["matchedBy"] ?? [],
      sources: sources.map((source) => {
        const record = source as Record<string, unknown>
        const bookId = typeof record["bookId"] === "string" ? record["bookId"] : null
        const page = typeof record["page"] === "number" ? record["page"] : null
        return [bookId, page] as [string | null, number | null]
      }),
    }
  })
}

function projectToolPayload(payload: Record<string, unknown>): ProjectedResult[] {
  if (Array.isArray(payload["results"])) {
    return projectResults(payload["results"] as Array<Record<string, unknown>>)
  }
  const entity = payload["entity"]
  if (payload["found"] === true && entity !== null && typeof entity === "object") {
    return projectResults([entity as Record<string, unknown>])
  }
  return []
}

function projectKnowledge(fn: ParityFn, args: Record<string, unknown>): ProjectedResult[] {
  switch (fn) {
    case "searchKnowledge":
      return projectResults(
        Knowledge.searchKnowledge(
          args as unknown as Parameters<typeof Knowledge.searchKnowledge>[0]
        ).results as unknown as Array<Record<string, unknown>>
      )
    case "getEntity": {
      const entity = Knowledge.getEntity(args as unknown as Parameters<typeof Knowledge.getEntity>[0])
      return entity ? projectResults([entity as unknown as Record<string, unknown>]) : []
    }
    case "searchEffects":
      return projectResults(
        Knowledge.searchEffects(
          args as unknown as Parameters<typeof Knowledge.searchEffects>[0]
        ).results as unknown as Array<Record<string, unknown>>
      )
    case "searchRules":
      return projectResults(
        Knowledge.searchRules(
          args as unknown as Parameters<typeof Knowledge.searchRules>[0]
        ).results as unknown as Array<Record<string, unknown>>
      )
    default:
      throw new Error(`função de paridade desconhecida: ${String(fn)}`)
  }
}

function compareParity(
  fn: ParityFn,
  args: Record<string, unknown>,
  payload: Record<string, unknown>
): ParityResult {
  const fromTool = projectToolPayload(payload)
  const fromLibrary = projectKnowledge(fn, args)
  if (sameJson(fromTool, fromLibrary)) return { fn, status: "ok" }
  return {
    fn,
    status: "fail",
    detail: `MCP=${stableJson(fromTool)} · Knowledge.${fn}=${stableJson(fromLibrary)}`,
  }
}

// ── One case ──────────────────────────────────────────────────────────────────

/**
 * Runs one case through `callTool` and evaluates every expectation.
 *
 * Never throws for a broken expectation: the failures accumulate in the result
 * so the CLI and the spec can report them. Genuine I/O/parse errors propagate.
 */
export async function evaluateCase(evalCase: EvalCase): Promise<CaseResult> {
  const expectations = evalCase.expect
  const failures: string[] = []
  let checks = 0

  const toolResult = await callTool(evalCase.call.tool, evalCase.call.args)
  const rawText = toolResult.content[0]?.text ?? ""
  const payload = bodyOf(toolResult)
  const isError = toolResult.isError === true

  // 1. Error-vs-success contract.
  const expectsError = expectations.isError === true
  checks += 1
  if (expectsError && !isError) {
    failures.push(`esperava isError, mas a chamada respondeu com sucesso`)
  } else if (!expectsError && isError) {
    const message = typeof payload["message"] === "string" ? payload["message"] : rawText
    failures.push(`não esperava isError: ${message}`)
  }

  if (expectsError) {
    checks += 1
    if (typeof payload["error"] !== "string" || payload["error"].length === 0) {
      failures.push(`payload de erro sem código "error"`)
    }
    const message = typeof payload["message"] === "string" ? payload["message"] : ""
    checks += 1
    if (message.length === 0) failures.push(`payload de erro sem "message"`)
    for (const fragment of expectations.messageIncludes ?? []) {
      checks += 1
      if (!message.includes(fragment)) {
        failures.push(`mensagem de erro não contém ${JSON.stringify(fragment)}`)
      }
    }
    checks += 1
    if (looksLikeStack(rawText) || payload["stack"] !== undefined) {
      failures.push(`payload de erro vaza stack trace ou caminho de arquivo`)
    }
  }

  // 2. Returned ids, inclusion/exclusion, count.
  const returnedIds = actualIds(payload)
  const returnedSet = new Set(returnedIds)
  const mustInclude = expectations.mustInclude
  const mustIncludeSet = new Set(mustInclude)
  const missing = mustInclude.filter((ref) => !returnedSet.has(ref))
  const forbidden = expectations.mustExclude.filter((ref) => returnedSet.has(ref))

  checks += 1
  if (missing.length > 0) failures.push(`faltou: ${missing.join(", ")}`)
  checks += 1
  if (forbidden.length > 0) failures.push(`apareceu o proibido: ${forbidden.join(", ")}`)
  checks += 1
  if (returnedIds.length < expectations.minCount) {
    failures.push(
      `esperava ao menos ${expectations.minCount} resultado(s), vieram ${returnedIds.length}`
    )
  }

  const returnedField = payload["returned"]
  if (typeof returnedField === "number") {
    checks += 1
    if (returnedField !== returnedIds.length) {
      failures.push(`"returned" (${returnedField}) não casa com os resultados (${returnedIds.length})`)
    }
  }
  const totalField = payload["total"]
  if (typeof totalField === "number" && typeof returnedField === "number") {
    checks += 1
    if (totalField < returnedField) {
      failures.push(`"total" (${totalField}) menor que "returned" (${returnedField})`)
    }
  }

  // 3. Field expectations (deep equality; `null` = absent).
  //
  //    `fields` is a two-level map: a top-level envelope path (`returned`,
  //    `indexOccurrences[0].page`, …) or a `type:id` key whose value is another
  //    map of paths relative to that result (`sources[0].page`, …).
  for (const [path, expected] of Object.entries(expectations.fields ?? {})) {
    const isEntityRef = /^[a-z_]+:/.test(path)
    const entityScoped =
      isEntityRef && expected !== null && typeof expected === "object" && !Array.isArray(expected)

    if (entityScoped) {
      const root = resultFor(payload, path)
      if (root === null) {
        checks += 1
        failures.push(`campo ${path}: a entidade não foi retornada`)
        continue
      }
      for (const [innerPath, innerExpected] of Object.entries(
        expected as Record<string, unknown>
      )) {
        const actual = resolvePath(root, tokenizePath(innerPath))
        checks += 1
        if (!sameJson(actual, innerExpected)) {
          failures.push(
            `campo ${path}.${innerPath}: esperado ${stableJson(
              innerExpected
            )}, obtido ${stableJson(actual)}`
          )
        }
      }
      continue
    }

    const actual = resolvePath(payload, tokenizePath(path))
    checks += 1
    if (!sameJson(actual, expected)) {
      failures.push(`campo ${path}: esperado ${stableJson(expected)}, obtido ${stableJson(actual)}`)
    }
  }

  // 4. Exhaustiveness: extras are only a failure when the set is closed.
  const extras = returnedIds.filter((ref) => !mustIncludeSet.has(ref))
  if (expectations.exhaustive) {
    checks += 1
    if (mustInclude.length === 0) {
      failures.push(`caso exaustivo sem "mustInclude" (não há como provar o conjunto)`)
    }
    if (extras.length > 0) {
      failures.push(`resultado extra em caso exaustivo: ${extras.join(", ")}`)
    }
  }

  // 5. Same-core parity, when the case asks for it.
  let parity: ParityResult | undefined
  if (evalCase.parity !== undefined) {
    parity = compareParity(evalCase.parity.fn, evalCase.call.args, payload)
    checks += 1
    if (parity.status === "fail") {
      failures.push(`paridade com Knowledge.${parity.fn}: ${parity.detail ?? "divergiu"}`)
    }
  }

  // 6. Metrics. Recall is vacuous (1) when there is nothing to find; precision
  //    only exists for a closed (exhaustive) expected set.
  const hits = mustInclude.filter((ref) => returnedSet.has(ref)).length
  const recall = mustInclude.length === 0 ? 1 : hits / mustInclude.length
  const precision = expectations.exhaustive
    ? returnedIds.length === 0
      ? mustInclude.length === 0
        ? 1
        : 0
      : hits / returnedIds.length
    : null

  return {
    id: evalCase.id,
    source: evalCase.source,
    question: evalCase.question,
    reviewed: evalCase.reviewed,
    tool: evalCase.call.tool,
    args: evalCase.call.args,
    status: failures.length === 0 ? "ok" : "fail",
    isError,
    returnedIds,
    missing,
    forbidden,
    extras,
    recall,
    precision,
    total: typeof totalField === "number" ? totalField : null,
    checks,
    failures,
    payload,
    ...(parity !== undefined ? { parity } : {}),
  }
}

/** Evaluates a list of cases sequentially (the DB connection is shared). */
export async function evaluateCases(cases: readonly EvalCase[]): Promise<CaseResult[]> {
  const results: CaseResult[] = []
  for (const evalCase of cases) results.push(await evaluateCase(evalCase))
  return results
}

// ── Aggregate ─────────────────────────────────────────────────────────────────

function mean(values: number[]): number | null {
  if (values.length === 0) return null
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

/** Computes the aggregate metrics over the evaluated cases only. */
export function summarise(results: readonly CaseResult[]): EvalSummary {
  const precisionResults = results.filter((result) => result.precision !== null)
  return {
    cases: results.length,
    ok: results.filter((result) => result.status === "ok").length,
    failed: results.filter((result) => result.status === "fail").length,
    reviewed: results.filter((result) => result.reviewed).map((result) => result.id),
    pending: results.filter((result) => !result.reviewed).map((result) => result.id),
    meanRecall: mean(results.map((result) => result.recall)),
    meanPrecision: mean(precisionResults.map((result) => result.precision as number)),
    precisionCases: precisionResults.map((result) => result.id),
  }
}

// ── Data version ──────────────────────────────────────────────────────────────

interface DataVersion {
  declared: { package: string; dbFile: string }
  package: string
  dbFile: string
  dbModifiedAt: string | null
  matchesDeclared: boolean
  warnings: string[]
}

function describeDataVersion(set: EvalSet): DataVersion {
  const warnings: string[] = []
  const dbPath = resolve(REPO_ROOT, set.dataVersion.dbFile || "db/tormenta20.sqlite3")
  let dbModifiedAt: string | null = null
  if (existsSync(dbPath)) {
    dbModifiedAt = statSync(dbPath).mtime.toISOString()
  } else {
    warnings.push(`banco não encontrado: ${dbPath}`)
  }

  const version = packageVersion()
  if (version !== set.dataVersion.package) {
    warnings.push(
      `versão do pacote (${version}) difere da declarada no conjunto (${set.dataVersion.package}); atualize "dataVersion.package"`
    )
  }

  return {
    declared: set.dataVersion,
    package: version,
    dbFile: set.dataVersion.dbFile,
    dbModifiedAt,
    matchesDeclared: version === set.dataVersion.package,
    warnings,
  }
}

// ── CLI ───────────────────────────────────────────────────────────────────────

interface CliOptions {
  json: boolean
  verbose: boolean
  caseId?: string
  onlyPending: boolean
  onlyReviewed: boolean
  help: boolean
}

const USAGE = `Uso: tsx scripts/eval-knowledge.ts [opções]

  --json            relatório JSON no stdout (sem cabeçalho humano)
  --case <id>       executa apenas o caso informado
  --only-pending    só casos com reviewed: false
  --only-reviewed   só casos com reviewed: true
  --verbose         imprime o payload completo de cada chamada
  --help            esta mensagem

Saída: 0 quando todos os casos executados passam; 1 caso contrário.`

function parseCli(argv: string[]): CliOptions {
  const options: CliOptions = {
    json: false,
    verbose: false,
    onlyPending: false,
    onlyReviewed: false,
    help: false,
  }

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    switch (arg) {
      case "--json":
        options.json = true
        break
      case "--verbose":
        options.verbose = true
        break
      case "--only-pending":
        options.onlyPending = true
        break
      case "--only-reviewed":
        options.onlyReviewed = true
        break
      case "--case": {
        const value = argv[index + 1]
        if (value === undefined || value.startsWith("--")) {
          throw new Error(`--case exige um id`)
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

  if (options.onlyPending && options.onlyReviewed) {
    throw new Error("--only-pending e --only-reviewed são mutuamente exclusivos")
  }
  if (options.caseId !== undefined && (options.onlyPending || options.onlyReviewed)) {
    throw new Error("--case não combina com --only-pending/--only-reviewed")
  }

  return options
}

let failures = 0

function header(title: string): void {
  console.log("\n" + "─".repeat(78))
  console.log(`  ${title}`)
  console.log("─".repeat(78))
}

function formatNumber(value: number | null): string {
  return value === null ? "—" : value.toFixed(3)
}

function printCase(result: CaseResult, index: number, size: number, verbose: boolean): void {
  const mark = result.status === "ok" ? "✓" : "✗"
  const precision = result.precision === null ? "precisão n/a" : `precisão ${formatNumber(result.precision)}`
  console.log(
    `\n${mark} [${index + 1}/${size}] ${result.id} — ${result.status} · recall ${formatNumber(
      result.recall
    )} · ${precision}`
  )
  console.log(`   ${result.source} · ${result.tool} ${JSON.stringify(result.args)}`)
  console.log(`   Pergunta: ${result.question}`)
  console.log(
    `   Retornados (${result.returnedIds.length}${result.total === null ? "" : ` de ${result.total}`}): ${
      result.returnedIds.length === 0 ? "(nenhum)" : result.returnedIds.join(", ")
    }`
  )
  if (result.extras.length > 0) {
    console.log(`   Extras p/ revisão: ${result.extras.join(", ")}`)
  }
  if (!result.reviewed) console.log(`   ⏳ Pendente de revisão humana`)
  for (const failure of result.failures) console.log(`   ✗ ${failure}`)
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

  const set = loadEvalSet()
  const dataVersion = describeDataVersion(set)
  if (dataVersion.dbModifiedAt === null) {
    console.error(`erro: banco não encontrado em ${resolve(REPO_ROOT, set.dataVersion.dbFile)}`)
    console.error("Rode `npm run seed` (ou `bundle exec rake build_db`) antes da avaliação.")
    process.exitCode = 1
    return
  }

  let selected = set.cases
  if (options.caseId !== undefined) {
    selected = selected.filter((evalCase) => evalCase.id === options.caseId)
    if (selected.length === 0) {
      console.error(`erro: caso não encontrado: ${options.caseId}`)
      process.exitCode = 1
      return
    }
  }
  if (options.onlyPending) selected = selected.filter((evalCase) => !evalCase.reviewed)
  if (options.onlyReviewed) selected = selected.filter((evalCase) => evalCase.reviewed)

  const results = await evaluateCases(selected)
  const summary = summarise(results)
  failures = summary.failed

  if (options.json) {
    const report: EvalReport = {
      evalSet: {
        version: set.version,
        updatedAt: set.updatedAt,
        file: relative(REPO_ROOT, EVAL_FILE),
      },
      dataVersion: {
        declared: dataVersion.declared,
        package: dataVersion.package,
        dbFile: dataVersion.dbFile,
        dbModifiedAt: dataVersion.dbModifiedAt,
        matchesDeclared: dataVersion.matchesDeclared,
      },
      generatedAt: new Date().toISOString(),
      summary,
      cases: options.verbose
        ? results.map((result) => ({
            ...result,
            payload: JSON.parse(JSON.stringify(result.payload)),
          }))
        : results.map((result) => {
            const copy = { ...result }
            delete copy.payload
            return copy
          }),
      warnings: dataVersion.warnings,
    }
    console.log(JSON.stringify(report, null, 2))
    if (failures > 0) process.exitCode = 1
    return
  }

  header("Avaliação do Knowledge Engine — conjunto versionado (SPEC §11/Etapa 6, §12)")
  console.log(`  Conjunto: ${relative(REPO_ROOT, EVAL_FILE)} · versão ${set.version} · atualizado em ${set.updatedAt}`)
  console.log(`  Pacote: ${dataVersion.package} (declarado: ${set.dataVersion.package})`)
  console.log(`  Banco: ${set.dataVersion.dbFile} · modificado em ${dataVersion.dbModifiedAt}`)
  console.log(
    `  Casos executados: ${summary.cases} · revisados: ${summary.reviewed.length} · pendentes: ${summary.pending.length}`
  )
  for (const warning of dataVersion.warnings) console.log(`  ⚠ ${warning}`)

  if (results.length === 0) {
    console.log("\n  Nenhum caso casa com os filtros informados.")
    return
  }

  results.forEach((result, index) => {
    printCase(result, index, results.length, options.verbose)
  })

  header("Agregado")
  console.log(`  Casos: ${summary.cases} · ok: ${summary.ok} · falhas: ${summary.failed}`)
  console.log(`  Recall médio: ${formatNumber(summary.meanRecall)}`)
  console.log(
    `  Precisão média (${summary.precisionCases.length} caso(s) exaustivo(s)): ${formatNumber(
      summary.meanPrecision
    )}`
  )
  console.log(
    `  Pendentes de revisão (${summary.pending.length}): ${
      summary.pending.length === 0 ? "—" : summary.pending.join(", ")
    }`
  )
  console.log(
    `  Revisados (${summary.reviewed.length}): ${
      summary.reviewed.length === 0 ? "—" : summary.reviewed.join(", ")
    }`
  )
  if (summary.pending.length > 0) {
    console.log(
      "  Nota: casos pendentes NÃO são gate de release — o mantenedor precisa revisar e marcar `reviewed: true`."
    )
  }
  console.log(`\n  Resultado: ${failures === 0 ? "OK (exit 0)" : `FALHOU (${failures} caso(s), exit 1)`}`)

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
