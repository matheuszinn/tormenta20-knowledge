/**
 * Camada NL→tool — o gate de CI.
 *
 * O conjunto vive em `eval/cases/nl-eval.json`: 20 perguntas cruas (15 medidas
 * em `docs/knowledge-query.md` §18.4 e 5 do conteúdo novo), a rota que o motor DEVE tomar e as
 * entidades que a resposta precisa conter. Diferente de
 * `knowledge-eval.test.ts`, aqui o argumento não vem interpretado: o texto é o
 * que o usuário digitou.
 *
 * Três estágios, com papéis diferentes:
 *
 * - R1 (pergunta crua → `search_knowledge`) é MEDIÇÃO. O baseline muda quando
 *   o motor melhora; fixá-lo tornaria a suíte frágil. Este spec exige apenas
 *   que a medição seja produzida e que toda pergunta tenha sido executada.
 * - R2 (`expectedCall` → `mustInclude`) é o GATE. Um `it` por pergunta.
 * - R3 (campos do payload) é COBERTURA reportada, nunca reprovada — outra lane
 *   está expondo esses campos.
 *
 * Toda chamada usa `callTool`, o mesmo contrato de uma IA. Nada de SQL.
 */

import { existsSync } from "node:fs"
import { resolve } from "node:path"
import { beforeAll, describe, expect, it } from "vitest"

import { callTool, TOOL_NAMES } from "../../../src/ts/mcp/tools/index.js"
import {
  evaluateNlCases,
  loadNlEvalSet,
  NL_EVAL_FILE,
  REPO_ROOT,
  summariseNl,
  type NlCaseResult,
  type NlEvalSet,
} from "../../../scripts/eval-nl.js"

// ── Fixtures ──────────────────────────────────────────────────────────────────

const set: NlEvalSet = loadNlEvalSet()

/** `type:id`, exactly as the fixtures spell it. */
const ENTITY_REF = /^[a-z_]+:[a-z0-9_]+$/
const CASE_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/

let results: NlCaseResult[] = []

beforeAll(async () => {
  results = await evaluateNlCases(set.cases)
}, 120_000)

function resultOf(id: string): NlCaseResult {
  return results.find((result) => result.id === id) as NlCaseResult
}

// ── Shape of the versioned file ───────────────────────────────────────────────

describe("camada NL→tool — formato", () => {
  it("declara versão, data e versão de dados", () => {
    expect(set.version).toBeGreaterThanOrEqual(1)
    expect(set.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(typeof set.dataVersion.package).toBe("string")
    expect(set.dataVersion.package.length).toBeGreaterThan(0)
    expect(set.dataVersion.dbFile).toBe("db/tormenta20.sqlite3")
    expect(existsSync(resolve(REPO_ROOT, set.dataVersion.dbFile))).toBe(true)
    expect(existsSync(NL_EVAL_FILE)).toBe(true)
  })

  it("tem 20 perguntas, sem repetir ids, com ids slug", () => {
    const ids = set.cases.map((nlCase) => nlCase.id)
    expect(ids).toHaveLength(20)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(id, `id inválido: ${id}`).toMatch(CASE_ID)
  })

  it("cada caso traz pergunta, rota, expectativas e nota", () => {
    for (const nlCase of set.cases) {
      expect(nlCase.question.trim(), `${nlCase.id}: pergunta vazia`).not.toBe("")
      expect(nlCase.source, `${nlCase.id}: fonte ausente`).toMatch(/\S/)
      expect(nlCase.expectedCall, `${nlCase.id}: expectedCall ausente`).toBeTypeOf("object")
      expect(
        TOOL_NAMES,
        `${nlCase.id}: ferramenta desconhecida ${nlCase.expectedCall.tool}`
      ).toContain(nlCase.expectedCall.tool)
      expect(nlCase.expectedCall.args, nlCase.id).toBeTypeOf("object")
      expect(Array.isArray(nlCase.expectedCall.args), nlCase.id).toBe(false)

      const expectBlock = nlCase.expect
      expect(Array.isArray(expectBlock.mustInclude), nlCase.id).toBe(true)
      expect(Array.isArray(expectBlock.mustExclude), nlCase.id).toBe(true)
      expect(expectBlock.mustInclude.length, `${nlCase.id}: mustInclude vazio`).toBeGreaterThan(0)
      for (const ref of [...expectBlock.mustInclude, ...expectBlock.mustExclude]) {
        expect(ref, `${nlCase.id}: ref inválida ${ref}`).toMatch(ENTITY_REF)
      }

      expect(typeof expectBlock.note, `${nlCase.id}: nota ausente`).toBe("string")
      expect(expectBlock.note?.trim(), `${nlCase.id}: nota vazia`).not.toBe("")

      if (expectBlock.payloadFields !== undefined) {
        expect(Array.isArray(expectBlock.payloadFields), nlCase.id).toBe(false)
        for (const [ref, paths] of Object.entries(expectBlock.payloadFields)) {
          expect(ref, `${nlCase.id}: ref de payload inválida ${ref}`).toMatch(ENTITY_REF)
          expect(Array.isArray(paths), `${nlCase.id}: payloadFields.${ref} deve ser array`).toBe(true)
          expect(paths.length, `${nlCase.id}: payloadFields.${ref} vazio`).toBeGreaterThan(0)
          for (const path of paths) expect(path.trim()).not.toBe("")
        }
      }
    }
  })

  it("toda pergunta é distinta e não vazia", () => {
    const questions = set.cases.map((nlCase) => nlCase.question.trim())
    for (const question of questions) expect(question.length).toBeGreaterThan(0)
    expect(new Set(questions).size).toBe(questions.length)
  })

  it("todo mustInclude existe no banco", async () => {
    const refs = [...new Set(set.cases.flatMap((nlCase) => nlCase.expect.mustInclude))]
    expect(refs.length).toBeGreaterThan(0)

    for (const ref of refs) {
      const separator = ref.indexOf(":")
      const type = ref.slice(0, separator)
      const id = ref.slice(separator + 1)
      const result = await callTool("get_entity", { id, type })
      const payload = JSON.parse(result.content[0]?.text ?? "{}") as {
        found?: unknown
        entity?: { id?: unknown; type?: unknown }
      }
      expect(result.isError, `${ref}: get_entity falhou`).not.toBe(true)
      expect(payload.found, `${ref}: não existe no banco`).toBe(true)
      expect(`${String(payload.entity?.type)}:${String(payload.entity?.id)}`, ref).toBe(ref)
    }
  })
})

// ── R2: the routing gate — one `it` per question ─────────────────────────────

describe("camada NL→tool — R2 (rota esperada → entidades necessárias)", () => {
  for (const nlCase of set.cases) {
    it(`${nlCase.id} — ${nlCase.question}`, () => {
      const result = resultOf(nlCase.id)
      expect(result, `${nlCase.id}: pergunta não foi executada`).toBeDefined()
      expect(
        result.r2.missing,
        `${nlCase.id}: a rota ${result.r2.tool} ${JSON.stringify(result.r2.args)} não devolveu ${result.r2.missing.join(", ")}`
      ).toEqual([])
      expect(result.r2.forbidden, `${nlCase.id}: apareceu o proibido`).toEqual([])
      expect(result.r2.isError, `${nlCase.id}: a rota respondeu com erro`).toBe(false)
      expect(result.r2.pass, `${nlCase.id}: R2 falhou`).toBe(true)
      expect(result.status, `${nlCase.id}: status do caso`).toBe("ok")
    })
  }
})

// ── R1: the baseline is measured, not pinned ─────────────────────────────────

describe("camada NL→tool — R1 (medição da pergunta crua)", () => {
  it("executa a pergunta crua de todos os casos e produz o baseline", () => {
    expect(results).toHaveLength(set.cases.length)
    expect(new Set(results.map((result) => result.id)).size).toBe(set.cases.length)

    for (const nlCase of set.cases) {
      const result = resultOf(nlCase.id)
      // R1 roda o texto do usuário, sem os argumentos canônicos de `expectedCall`.
      expect(result.r1.query, `${nlCase.id}: R1 não usou a pergunta crua`).toBe(nlCase.question)
      expect(typeof result.r1.hit, `${nlCase.id}: R1 sem veredito`).toBe("boolean")
      expect(Array.isArray(result.r1.returnedIds), nlCase.id).toBe(true)
      expect(result.r1.matched.length + result.r1.missing.length, nlCase.id).toBe(
        nlCase.expect.mustInclude.length
      )
      expect(result.r1.hit, nlCase.id).toBe(result.r1.missing.length === 0)
    }

    const summary = summariseNl(results)
    expect(summary.cases).toBe(set.cases.length)
    expect(summary.r1Hits + summary.r1Misses).toBe(summary.cases)
    expect(summary.r1HitRate).not.toBeNull()
    expect(summary.r1HitRate as number).toBeGreaterThanOrEqual(0)
    expect(summary.r1HitRate as number).toBeLessThanOrEqual(1)

    // O baseline não é afirmado a um número: reportá-lo é o contrato.
    console.log(
      `R1 (pergunta crua → search_knowledge): ${summary.r1Hits}/${summary.cases} ` +
        `(${((summary.r1HitRate as number) * 100).toFixed(1)}%) — medição, não gate`
    )
    for (const result of results.filter((item) => !item.r1.hit)) {
      console.log(`  · ${result.id}: faltou ${result.r1.missing.join(", ")}`)
    }
  })

  it("reporta R2 e R3 no agregado sem transformar R3 em gate", () => {
    const summary = summariseNl(results)
    expect(summary.r2Ok + summary.r2Failed).toBe(summary.cases)
    expect(summary.r2Failed).toBe(0)
    expect(summary.r3Present).toBeLessThanOrEqual(summary.r3Checked)
    if (summary.r3Checked > 0) {
      expect(summary.r3Coverage).not.toBeNull()
      expect(summary.r3Coverage as number).toBeGreaterThanOrEqual(0)
      expect(summary.r3Coverage as number).toBeLessThanOrEqual(1)
    }

    console.log(
      `R2: ${summary.r2Ok}/${summary.cases} ok · R3: ${summary.r3Present}/${summary.r3Checked} campo(s) ` +
        `(${summary.r3Coverage === null ? "—" : `${(summary.r3Coverage * 100).toFixed(1)}%`}) — cobertura, não gate`
    )
  })
})
