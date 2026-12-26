#!/usr/bin/env -S npx tsx
/**
 * Perguntas vagas: medição, não gate.
 *
 * Usage:
 *   tsx scripts/eval-nl-vagas.ts              # tabela PT-BR + agregado
 *   tsx scripts/eval-nl-vagas.ts --json       # relatório JSON no stdout
 *   tsx scripts/eval-nl-vagas.ts --case <id>  # uma pergunta só
 *
 * O conjunto é `eval/cases/nl-vagas.json`: as 20 perguntas da análise de
 * embeddings (2026-12-26) e as lacunas de rota do conteúdo novo. Cada caso
 * guarda a pergunta como o usuário escreveria, o tipo que a resposta tem, uma
 * reformulação com as palavras do livro e as respostas consideradas certas.
 *
 * Para cada pergunta o runner mede, entre os `limit` primeiros resultados, a
 * posição da primeira resposta certa em três colunas:
 *
 * - **crua** — `search_knowledge` com a pergunta e o filtro de tipo (o mesmo
 *   desenho da análise de embeddings, para comparar os números);
 * - **interpretador** — o que o motor faz hoje de ponta a ponta:
 *   `interpretQuestion(pergunta)` e a chamada que ele escolhe, sem filtro de
 *   tipo acrescentado à mão;
 * - **reformulada** — `search_knowledge` com as palavras do livro e o filtro
 *   de tipo. É o teto otimista da busca lexical atual.
 *
 * Nada aqui é gate: o número muda quando a busca melhora e não deve travar a
 * suíte. O spec (`spec/ts/eval/nl-vagas.test.ts`) exige só que o arquivo seja
 * bem formado, que toda resposta certa exista no banco e que a medição rode.
 * Toda chamada usa `callTool`, o mesmo contrato de uma IA.
 */

import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { pathToFileURL } from "node:url"

import { interpretQuestion } from "../src/ts/knowledge/interpreter.js"
import { callTool } from "../src/ts/mcp/tools/index.js"
import { actualIds, packageVersion, REPO_ROOT } from "./eval-knowledge.js"

export { REPO_ROOT }

export const NL_VAGAS_FILE = resolve(REPO_ROOT, "eval/cases/nl-vagas.json")

export type Grupo = "ajuste" | "controle"
export const GRUPOS: readonly Grupo[] = ["ajuste", "controle"]

export interface VagaCase {
  id: string
  source: string
  /** `ajuste` guiou a melhoria da busca; `controle` foi escrito antes e não guiou nada. */
  grupo: Grupo
  question: string
  cause: string
  types: string[]
  reformulated: string
  expect: { mustInclude: string[] }
}

export interface VagasSet {
  version: number
  updatedAt: string
  dataVersion: { package: string; dbFile: string }
  limit: number
  notes: string
  cases: VagaCase[]
}

export type Column = "crua" | "interpretador" | "reformulada"
export const COLUMNS: readonly Column[] = ["crua", "interpretador", "reformulada"]

export interface ColumnResult {
  tool: string
  args: Record<string, unknown>
  /** Posição (1-based) da primeira resposta certa, ou `null` quando não está entre os `limit` primeiros. */
  position: number | null
  returnedIds: string[]
  isError: boolean
}

export interface VagaResult {
  id: string
  grupo: Grupo
  question: string
  columns: Record<Column, ColumnResult>
}

export interface VagasSummary {
  cases: number
  limit: number
  hits: Record<Column, number>
  /** Os mesmos números, por grupo. */
  byGroup: Record<Grupo, { cases: number; hits: Record<Column, number> }>
}

export function loadVagasSet(file = NL_VAGAS_FILE): VagasSet {
  return JSON.parse(readFileSync(file, "utf8")) as VagasSet
}

async function measure(
  tool: string,
  args: Record<string, unknown>,
  expected: readonly string[]
): Promise<ColumnResult> {
  const result = await callTool(tool, args)
  const payload = JSON.parse(result.content[0]?.text ?? "{}") as Record<string, unknown>
  const returnedIds = actualIds(payload)
  const index = returnedIds.findIndex((ref) => expected.includes(ref))
  return {
    tool,
    args,
    position: index === -1 ? null : index + 1,
    returnedIds,
    isError: result.isError === true,
  }
}

export async function evaluateVaga(vaga: VagaCase, limit: number): Promise<VagaResult> {
  const expected = vaga.expect.mustInclude
  const crua = await measure("search_knowledge", { query: vaga.question, types: vaga.types, limit }, expected)

  const plan = interpretQuestion(vaga.question)
  const planArgs: Record<string, unknown> = { ...(plan?.args ?? { query: vaga.question }) }
  const planTool = plan?.tool ?? "search_knowledge"
  if (planTool !== "get_entity") planArgs["limit"] = limit
  const interpretador = await measure(planTool, planArgs, expected)

  const reformulada = await measure(
    "search_knowledge",
    { query: vaga.reformulated, types: vaga.types, limit },
    expected
  )
  return { id: vaga.id, grupo: vaga.grupo, question: vaga.question, columns: { crua, interpretador, reformulada } }
}

export async function evaluateVagas(set: VagasSet, cases = set.cases): Promise<VagaResult[]> {
  const results: VagaResult[] = []
  for (const vaga of cases) results.push(await evaluateVaga(vaga, set.limit))
  return results
}

export function summariseVagas(results: readonly VagaResult[], limit: number): VagasSummary {
  const empty = (): Record<Column, number> => ({ crua: 0, interpretador: 0, reformulada: 0 })
  const hits = empty()
  const byGroup = {
    ajuste: { cases: 0, hits: empty() },
    controle: { cases: 0, hits: empty() },
  }
  for (const result of results) {
    const group = byGroup[result.grupo]
    group.cases += 1
    for (const column of COLUMNS) {
      if (result.columns[column].position === null) continue
      hits[column] += 1
      group.hits[column] += 1
    }
  }
  return { cases: results.length, limit, hits, byGroup }
}

// ── CLI ───────────────────────────────────────────────────────────────────────

function cell(position: number | null): string {
  return position === null ? "não achou" : String(position)
}

function usage(): string {
  return [
    "Uso: tsx scripts/eval-nl-vagas.ts [--json] [--case <id>]",
    "",
    "Mede as perguntas vagas de eval/cases/nl-vagas.json em três colunas",
    "(crua, interpretador, reformulada). Medição, não gate: sai com 0 sempre",
    "que a medição roda.",
  ].join("\n")
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2)
  if (argv.includes("--help") || argv.includes("-h")) {
    console.log(usage())
    return
  }
  const json = argv.includes("--json")
  const caseIndex = argv.indexOf("--case")
  const caseId = caseIndex === -1 ? undefined : argv[caseIndex + 1]

  const set = loadVagasSet()
  const cases = caseId === undefined ? set.cases : set.cases.filter((vaga) => vaga.id === caseId)
  if (caseId !== undefined && cases.length === 0) {
    console.error(`caso não encontrado: ${caseId}`)
    process.exitCode = 1
    return
  }

  const results = await evaluateVagas(set, cases)
  const summary = summariseVagas(results, set.limit)

  if (json) {
    console.log(JSON.stringify({ package: packageVersion(), version: set.version, summary, results }, null, 2))
    return
  }

  console.log(`Perguntas vagas — tormenta20 ${packageVersion()} · conjunto v${set.version} (${set.updatedAt})`)
  console.log(`Posição da primeira resposta certa entre os ${set.limit} primeiros. Medição, não gate.\n`)
  console.log("| Grupo | Pergunta | Crua | Interpretador | Reformulada | Palavras da reformulação |")
  console.log("|---|---|---|---|---|---|")
  for (const [index, result] of results.entries()) {
    const vaga = cases[index] as VagaCase
    const { crua, interpretador, reformulada } = result.columns
    console.log(
      `| ${vaga.grupo} | ${vaga.question} | ${cell(crua.position)} | ${cell(interpretador.position)} | ` +
        `${cell(reformulada.position)} | ${vaga.reformulated} |`
    )
  }
  console.log(`\nAcertos entre os ${set.limit} primeiros:`)
  for (const grupo of GRUPOS) {
    const { hits, cases: total } = summary.byGroup[grupo]
    if (total === 0) continue
    console.log(
      `  ${grupo}: crua ${hits.crua}/${total} · interpretador ${hits.interpretador}/${total} · ` +
        `reformulada ${hits.reformulada}/${total}`
    )
  }
}

if (
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  await main()
}
