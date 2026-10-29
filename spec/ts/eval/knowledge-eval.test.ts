/**
 * Etapa 6 — the evaluation set as a CI gate.
 *
 * The fixtures live in `eval/cases/knowledge-eval.json` (data, reviewable in a
 * PR) and are executed through `callTool`, i.e. the same contract an AI host
 * uses over MCP. This spec fails when a shipped answer regresses, and it also
 * guards the fixture file's shape so a malformed expectation cannot pass
 * silently.
 *
 * The evaluator is shared with `scripts/eval-knowledge.ts` on purpose: a case
 * that fails here fails there, with the same failure messages. The CLI is the
 * qualitative report a human reads before a release; this file is the gate.
 *
 * Cases ship with `reviewed: false`. They become a release gate only after the
 * maintainer reviews them (see `eval/README.md`) — this spec runs them either
 * way so a regression is visible from day one.
 */

import { existsSync } from "node:fs"
import { resolve } from "node:path"
import { beforeAll, describe, expect, it } from "vitest"

import { TOOL_NAMES } from "../../../src/ts/mcp/tools/index.js"
import {
  evaluateCases,
  loadEvalSet,
  REPO_ROOT,
  summarise,
  type CaseResult,
  type EvalSet,
} from "../../../scripts/eval-knowledge.js"

// ── Fixtures ──────────────────────────────────────────────────────────────────

const set: EvalSet = loadEvalSet()

/** `type:id`, exactly as the fixtures spell it. */
const ENTITY_REF = /^[a-z_]+:[a-z0-9_]+$/
const CASE_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/

let results: CaseResult[] = []

beforeAll(async () => {
  results = await evaluateCases(set.cases)
}, 120_000)

function resultOf(id: string): CaseResult {
  return results.find((result) => result.id === id) as CaseResult
}

// ── Shape of the versioned file ───────────────────────────────────────────────

describe("conjunto de avaliação — formato", () => {
  it("declara versão, data e versão de dados", () => {
    expect(set.version).toBe(4)
    expect(set.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(typeof set.dataVersion.package).toBe("string")
    expect(set.dataVersion.package.length).toBeGreaterThan(0)
    expect(set.dataVersion.dbFile).toBe("db/tormenta20.sqlite3")
    expect(existsSync(resolve(REPO_ROOT, set.dataVersion.dbFile))).toBe(true)
  })

  it("não repete ids e usa ids slug", () => {
    const ids = set.cases.map((evalCase) => evalCase.id)
    expect(ids.length).toBeGreaterThan(0)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(id, `id inválido: ${id}`).toMatch(CASE_ID)
  })

  it("cada caso traz os campos obrigatórios e uma ferramenta conhecida", () => {
    for (const evalCase of set.cases) {
      expect(evalCase.source, evalCase.id).toMatch(/\S/)
      expect(evalCase.question, evalCase.id).toMatch(/\S/)
      expect(typeof evalCase.reviewed, `${evalCase.id}: reviewed deve ser boolean`).toBe("boolean")
      expect(TOOL_NAMES, `${evalCase.id}: ferramenta desconhecida`).toContain(evalCase.call.tool)
      expect(evalCase.call.args, evalCase.id).toBeTypeOf("object")
      expect(Array.isArray(evalCase.call.args), evalCase.id).toBe(false)

      const expectBlock = evalCase.expect
      expect(Array.isArray(expectBlock.mustInclude), evalCase.id).toBe(true)
      expect(Array.isArray(expectBlock.mustExclude), evalCase.id).toBe(true)
      expect(typeof expectBlock.exhaustive, evalCase.id).toBe("boolean")
      expect(Number.isInteger(expectBlock.minCount), evalCase.id).toBe(true)
      expect(expectBlock.minCount, evalCase.id).toBeGreaterThanOrEqual(0)
      for (const ref of [...expectBlock.mustInclude, ...expectBlock.mustExclude]) {
        expect(ref, `${evalCase.id}: ref inválida ${ref}`).toMatch(ENTITY_REF)
      }
      if (expectBlock.fields !== undefined) {
        expect(expectBlock.fields, evalCase.id).toBeTypeOf("object")
        expect(Array.isArray(expectBlock.fields), evalCase.id).toBe(false)
      }
      if (expectBlock.isError !== undefined) {
        expect(typeof expectBlock.isError, evalCase.id).toBe("boolean")
      }
      if (expectBlock.messageIncludes !== undefined) {
        expect(Array.isArray(expectBlock.messageIncludes), evalCase.id).toBe(true)
      }
      if (evalCase.parity !== undefined) {
        expect(
          ["searchKnowledge", "getEntity", "searchEffects", "searchRules"],
          `${evalCase.id}: parity.fn desconhecida`
        ).toContain(evalCase.parity.fn)
      }
    }
  })

  it("casos exaustivos enumeram o conjunto esperado", () => {
    for (const evalCase of set.cases) {
      if (!evalCase.expect.exhaustive) continue
      expect(
        evalCase.expect.mustInclude.length,
        `${evalCase.id}: exaustivo exige mustInclude não vazio`
      ).toBeGreaterThan(0)
    }
  })

  it("casos de erro não esperam entidades nem resultados", () => {
    for (const evalCase of set.cases) {
      if (evalCase.expect.isError !== true) continue
      expect(evalCase.expect.mustInclude, evalCase.id).toEqual([])
      expect(evalCase.expect.minCount, evalCase.id).toBe(0)
    }
  })
})

// ── The regression gate: one `it` per case ────────────────────────────────────

describe("conjunto de avaliação — casos", () => {
  for (const evalCase of set.cases) {
    it(`${evalCase.id} — ${evalCase.question}`, () => {
      const result = resultOf(evalCase.id)
      expect(result, `${evalCase.id}: caso não foi executado`).toBeDefined()
      expect(result.failures, `${evalCase.id} falhou:\n- ${result.failures.join("\n- ")}`).toEqual([])
      expect(result.status).toBe("ok")
    })
  }
})

// ── Aggregate ─────────────────────────────────────────────────────────────────

describe("conjunto de avaliação — agregado", () => {
  it("executa todos os casos, sem pular nenhum", () => {
    expect(results).toHaveLength(set.cases.length)
    expect(new Set(results.map((result) => result.id)).size).toBe(set.cases.length)
    for (const evalCase of set.cases) {
      expect(
        results.some((result) => result.id === evalCase.id),
        `caso não executado: ${evalCase.id}`
      ).toBe(true)
    }
  })

  it("não tem falha e separa revisados de pendentes", () => {
    const summary = summarise(results)
    expect(summary.cases).toBe(set.cases.length)
    expect(summary.failed).toBe(0)
    expect(summary.ok).toBe(set.cases.length)
    expect(summary.reviewed.length + summary.pending.length).toBe(set.cases.length)

    const pendingInFile = set.cases.filter((evalCase) => !evalCase.reviewed).map((c) => c.id)
    expect(summary.pending).toEqual(pendingInFile)
  })

  it("reporta recall por caso e precisão só onde o conjunto é exaustivo", () => {
    for (const result of results) {
      expect(result.recall, result.id).toBeGreaterThanOrEqual(0)
      expect(result.recall, result.id).toBeLessThanOrEqual(1)
      const evalCase = set.cases.find((candidate) => candidate.id === result.id) as EvalSet["cases"][number]
      if (evalCase.expect.exhaustive) {
        expect(result.precision, `${result.id}: caso exaustivo deve ter precisão`).not.toBeNull()
      } else {
        expect(result.precision, `${result.id}: precisão só existe para conjunto exaustivo`).toBeNull()
      }
    }
  })
})
