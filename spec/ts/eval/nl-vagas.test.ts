/**
 * Perguntas vagas — formato e medição, nunca um número fixo.
 *
 * O conjunto vive em `eval/cases/nl-vagas.json` e é medido por
 * `scripts/eval-nl-vagas.ts` em três colunas (crua, interpretador,
 * reformulada). Este spec não afirma quantas perguntas a busca acerta: o
 * número muda quando a busca melhora. Ele exige que o arquivo seja bem
 * formado, que toda resposta certa exista no banco e que a medição rode para
 * toda pergunta nas três colunas.
 */

import { existsSync } from "node:fs"
import { resolve } from "node:path"
import { beforeAll, describe, expect, it } from "vitest"

import { callTool } from "../../../src/ts/mcp/tools/index.js"
import {
  COLUMNS,
  evaluateVagas,
  loadVagasSet,
  REPO_ROOT,
  summariseVagas,
  type VagaResult,
} from "../../../scripts/eval-nl-vagas.js"

const set = loadVagasSet()
const ENTITY_REF = /^[a-z_]+:[a-z0-9_]+$/
const CASE_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/

let results: VagaResult[] = []

beforeAll(async () => {
  results = await evaluateVagas(set)
}, 120_000)

describe("perguntas vagas — formato", () => {
  it("declara versão, data, versão de dados e limite", () => {
    expect(set.version).toBeGreaterThanOrEqual(1)
    expect(set.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(set.dataVersion.dbFile).toBe("db/tormenta20.sqlite3")
    expect(existsSync(resolve(REPO_ROOT, set.dataVersion.dbFile))).toBe(true)
    expect(set.limit).toBeGreaterThan(0)
    expect(set.notes.trim()).not.toBe("")
  })

  it("ids e perguntas são únicos; cada caso tem tipo, reformulação e respostas", () => {
    const ids = set.cases.map((vaga) => vaga.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(new Set(set.cases.map((vaga) => vaga.question.trim())).size).toBe(ids.length)
    for (const vaga of set.cases) {
      expect(vaga.id, `id inválido: ${vaga.id}`).toMatch(CASE_ID)
      expect(vaga.question.trim(), vaga.id).not.toBe("")
      expect(vaga.reformulated.trim(), vaga.id).not.toBe("")
      expect(vaga.source.trim(), vaga.id).not.toBe("")
      expect(vaga.cause.trim(), vaga.id).not.toBe("")
      expect(["ajuste", "controle"], `${vaga.id}: grupo inválido`).toContain(vaga.grupo)
      expect(vaga.types.length, `${vaga.id}: sem tipo`).toBeGreaterThan(0)
      expect(vaga.expect.mustInclude.length, `${vaga.id}: sem resposta certa`).toBeGreaterThan(0)
      for (const ref of vaga.expect.mustInclude) expect(ref, vaga.id).toMatch(ENTITY_REF)
      for (const ref of vaga.expect.mustInclude) {
        expect(vaga.types, `${vaga.id}: ${ref} fora dos tipos declarados`).toContain(ref.split(":")[0])
      }
    }
  })

  it("toda resposta certa existe no banco", async () => {
    const refs = [...new Set(set.cases.flatMap((vaga) => vaga.expect.mustInclude))]
    for (const ref of refs) {
      const [type, id] = ref.split(":") as [string, string]
      const result = await callTool("get_entity", { id, type })
      const payload = JSON.parse(result.content[0]?.text ?? "{}") as { found?: unknown }
      expect(result.isError, `${ref}: get_entity falhou`).not.toBe(true)
      expect(payload.found, `${ref}: não existe no banco`).toBe(true)
    }
  })
})

describe("perguntas vagas — medição", () => {
  it("mede toda pergunta nas três colunas, sem erro de ferramenta", () => {
    expect(results).toHaveLength(set.cases.length)
    for (const result of results) {
      for (const column of COLUMNS) {
        const measured = result.columns[column]
        expect(measured.isError, `${result.id}/${column}: a chamada respondeu com erro`).toBe(false)
        expect(measured.returnedIds.length, `${result.id}/${column}`).toBeLessThanOrEqual(set.limit)
        if (measured.position !== null) {
          expect(measured.position).toBeGreaterThanOrEqual(1)
          expect(measured.position).toBeLessThanOrEqual(set.limit)
        }
      }
      // A coluna crua roda o texto do usuário, sem reformular.
      expect(result.columns.crua.args["query"]).toBe(result.question)
    }

    const summary = summariseVagas(results, set.limit)
    expect(summary.byGroup.ajuste.cases + summary.byGroup.controle.cases).toBe(summary.cases)
    expect(summary.byGroup.controle.cases, "o grupo de controle não pode sumir").toBeGreaterThan(0)
    for (const column of COLUMNS) {
      expect(summary.hits[column]).toBeGreaterThanOrEqual(0)
      expect(summary.hits[column]).toBeLessThanOrEqual(summary.cases)
    }
    console.log(
      `Perguntas vagas (top ${set.limit}): crua ${summary.hits.crua}/${summary.cases} · ` +
        `interpretador ${summary.hits.interpretador}/${summary.cases} · ` +
        `reformulada ${summary.hits.reformulada}/${summary.cases} — medição, não gate`
    )
  })
})
