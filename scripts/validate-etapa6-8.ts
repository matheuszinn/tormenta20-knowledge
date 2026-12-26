#!/usr/bin/env -S npx tsx
/**
 * Resumo de validação das Etapas 6 e 8, num comando só.
 *
 * Usage:
 *   tsx scripts/validate-etapa6-8.ts
 *
 * Roda os três conjuntos de avaliação pelo mesmo contrato de uma IA
 * (`callTool`) e imprime, por Etapa, o que é gate e o que é só medição. Não
 * substitui a suíte (`npm test`, `bundle exec rspec`, paridade dos seeders):
 * o roteiro completo está em `docs/validacao-etapas-6-e-8.md`.
 *
 * Sai com 1 quando algum gate falha: um caso do golden de conhecimento, R2 do
 * golden NL→tool ou o interpretador fora da rota do golden. As medições (R1,
 * R3 e as perguntas vagas) nunca mudam o exit code.
 *
 * Este script não marca nada como validado. Quem decide é o mantenedor.
 */

import { interpretQuestion } from "../src/ts/knowledge/interpreter.js"
import { evaluateCases, loadEvalSet, packageVersion, summarise } from "./eval-knowledge.js"
import { evaluateNlCases, loadNlEvalSet, summariseNl } from "./eval-nl.js"
import { evaluateVagas, loadVagasSet, summariseVagas } from "./eval-nl-vagas.js"

const DECISIVE_ARGUMENT: Readonly<Record<string, string>> = {
  search_knowledge: "query",
  search_rules: "query",
  search_effects: "target",
  get_entity: "id",
}

let failures = 0

function gate(label: string, pass: boolean, detail: string): void {
  if (!pass) failures += 1
  console.log(`  ${pass ? "✓" : "✗"} ${label} — ${detail}`)
}

function measured(label: string, detail: string): void {
  console.log(`  · ${label} — ${detail} (medição, não gate)`)
}

function pct(value: number | null): string {
  return value === null ? "—" : value.toFixed(3)
}

console.log(`Validação das Etapas 6 e 8 — tormenta20 ${packageVersion()}\n`)

// ── Etapa 6 — conjunto de avaliação versionado ───────────────────────────────

const knowledgeSet = loadEvalSet()
const knowledge = summarise(await evaluateCases(knowledgeSet.cases))
console.log(`Etapa 6 — golden de conhecimento (v${knowledgeSet.version}, ${knowledgeSet.updatedAt})`)
gate(
  "todos os casos passam",
  knowledge.failed === 0,
  `${knowledge.ok}/${knowledge.cases} ok · recall médio ${pct(knowledge.meanRecall)} · ` +
    `precisão ${pct(knowledge.meanPrecision)} em ${knowledge.precisionCases.length} caso(s) exaustivo(s)`
)
console.log(
  `  · revisão humana — ${knowledge.reviewed.length}/${knowledge.cases} revisados. ` +
    "Um caso só vira gate de release com `reviewed: true`, e quem marca é o mantenedor."
)

// ── Etapa 8 — linguagem natural ──────────────────────────────────────────────

const nlSet = loadNlEvalSet()
const nl = summariseNl(await evaluateNlCases(nlSet.cases))
console.log(`\nEtapa 8 — golden NL→tool (v${nlSet.version}, ${nlSet.updatedAt})`)
gate("R2: a rota esperada devolve as entidades", nl.r2Failed === 0, `${nl.r2Ok}/${nl.cases}`)

const offRoute = nlSet.cases.filter((nlCase) => {
  const call = interpretQuestion(nlCase.question)
  const key = DECISIVE_ARGUMENT[nlCase.expectedCall.tool]
  return (
    call === null ||
    key === undefined ||
    call.tool !== nlCase.expectedCall.tool ||
    call.args[key] !== nlCase.expectedCall.args[key] ||
    ["creatureType", "movement", "ndMin", "ndMax"].some(
      (filter) => filter in nlCase.expectedCall.args && call.args[filter] !== nlCase.expectedCall.args[filter]
    )
  )
})
gate(
  "o interpretador escolhe a rota do golden",
  offRoute.length === 0,
  `${nlSet.cases.length - offRoute.length}/${nlSet.cases.length}` +
    (offRoute.length > 0 ? ` · fora: ${offRoute.map((nlCase) => nlCase.id).join(", ")}` : "")
)
measured("R1: pergunta crua na busca", `${nl.r1Hits}/${nl.cases}`)
measured("R3: campos do payload", `${nl.r3Present}/${nl.r3Checked}`)

const vagasSet = loadVagasSet()
const vagas = summariseVagas(await evaluateVagas(vagasSet), vagasSet.limit)
console.log(`\nEtapa 8 — perguntas vagas (v${vagasSet.version}, top ${vagasSet.limit})`)
for (const grupo of ["ajuste", "controle"] as const) {
  const { hits, cases } = vagas.byGroup[grupo]
  measured(
    `${grupo}: crua / interpretador / reformulada`,
    `${hits.crua}/${cases} · ${hits.interpretador}/${cases} · ${hits.reformulada}/${cases}`
  )
}

console.log(
  `\n${failures === 0 ? "Gates verdes." : `${failures} gate(s) falharam.`} ` +
    "Falta rodar a suíte completa (passo 1 do roteiro) e a revisão por amostra (passo 3)."
)
process.exitCode = failures === 0 ? 0 : 1
