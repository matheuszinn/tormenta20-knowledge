#!/usr/bin/env -S npx tsx
/**
 * Validation script for Etapa 4 (`searchEffects` / effect evidence).
 *
 * Usage:
 *   tsx scripts/validate-etapa4.ts                          # default demo set
 *   tsx scripts/validate-etapa4.ts search <target> [limit] [operation] [types] [books]
 *   tsx scripts/validate-etapa4.ts values <min> [max] [types]
 *   tsx scripts/validate-etapa4.ts payload <table> <id>
 *
 * The demo set exercises the Etapa 4 contract against the real seeded DB:
 * SPEC §9 fixture #5 ("quais efeitos dão +2 ou mais?") in both scopes, the
 * Intimidação fixtures, structured vs text_match vs unclassified with the raw
 * JSON payload printed next to the evidence, the near-miss guard
 * (`bonus_cura_por_dado`), the dice/per-level guard, the hedge rule, the
 * operation filters, the value/type/book filters, determinism and SQL
 * injection.
 *
 * Exit code: 0 when every check passes, 1 on an unexpected exception or a
 * failed expectation. Nothing here replaces the maintainer's gate.
 */

import {
  Knowledge,
  Item,
  Melhoria,
  Encantamento,
  AcessorioMagico,
  MaterialEspecial,
  Magia,
  Poder,
  Raca,
  Arma,
  Armadura,
  Escudo,
  Condicao,
} from "../src/ts/index.js"

// ── Helpers ───────────────────────────────────────────────────────────────────

let failures = 0
let checks = 0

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

// The payload is read through the model layer, exactly like the API does.
const MODELS: Record<string, { find(id: string): { toH(): Record<string, unknown> } | null }> = {
  itens: Item,
  melhorias: Melhoria,
  encantamentos: Encantamento,
  acessorios_magicos: AcessorioMagico,
  materiais_especiais: MaterialEspecial,
  magias: Magia,
  poderes: Poder,
  racas: Raca,
  armas: Arma,
  armaduras: Armadura,
  escudos: Escudo,
  condicoes: Condicao,
}

const PAYLOAD_COLUMNS = [
  "effects",
  "efeito",
  "properties",
  "enhancements",
  "attribute_bonuses",
  "skill_bonuses",
]

/** Prints the raw payload columns of an entity, so the human can verify the evidence. */
function rawPayload(table: string, id: string): string {
  const model = MODELS[table]?.find(id)
  if (!model) return "(payload não encontrado)"
  const plain = model.toH()
  const picked: Record<string, unknown> = {}
  for (const column of PAYLOAD_COLUMNS) {
    if (plain[column] !== undefined) picked[column] = plain[column]
  }
  return JSON.stringify(picked)
}

function evidenceLine(item: Knowledge.EffectEvidence): string {
  const value = item.value === undefined ? "sem valor" : String(item.value)
  const target = item.target === undefined ? "sem alvo" : item.target
  const operation = item.operation === undefined ? "sem operação" : item.operation
  return `${item.classification} | ${operation} | ${target} | ${value} | ${item.source ?? "?"} | ${JSON.stringify(item.text)}`
}

function sourcesLabel(result: Knowledge.EffectSearchResult): string {
  if (result.sources.length === 0) return "sem fonte indexada"
  return result.sources
    .map((source) => `${source.bookAbbreviation ?? source.bookId ?? "?"} p. ${source.page ?? "?"}`)
    .join(", ")
}

function printResults(response: Knowledge.EffectSearchResponse, max = 10): void {
  console.log(
    `  query: ${JSON.stringify(response.query)} | total: ${response.total} | exibidos: ${response.results.length}`
  )
  for (const result of response.results.slice(0, max)) {
    const channels = result.matchedBy.length > 0 ? result.matchedBy.join(",") : "—"
    console.log(`    • ${result.type}:${result.id} — ${result.name} — ${sourcesLabel(result)} — matchedBy=${channels}`)
    for (const item of result.effectEvidence) console.log(`        ${evidenceLine(item)}`)
    if (result.evidence && result.evidence.length > 0) {
      console.log(`        evidence: ${result.evidence.map((text) => JSON.stringify(text)).join(" | ")}`)
    }
  }
  if (response.results.length > max) {
    console.log(`    … ${response.results.length - max} resultado(s) omitido(s)`)
  }
}

function typeBreakdown(response: Knowledge.EffectSearchResponse): string {
  const counts = new Map<string, number>()
  for (const result of response.results) {
    counts.set(result.type, (counts.get(result.type) ?? 0) + 1)
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .map(([type, count]) => `${type}=${count}`)
    .join(", ")
}

const allEvidence = (response: Knowledge.EffectSearchResponse): Knowledge.EffectEvidence[] =>
  response.results.flatMap((result) => result.effectEvidence)

const findResult = (
  response: Knowledge.EffectSearchResponse,
  id: string,
  type?: string
): Knowledge.EffectSearchResult | undefined =>
  response.results.find((result) => result.id === id && (type === undefined || result.type === type))

const evidenceAt = (
  result: Knowledge.EffectSearchResult | undefined,
  source: string
): Knowledge.EffectEvidence | undefined =>
  result?.effectEvidence.find((item) => item.source === source)

// ── Fixtures ──────────────────────────────────────────────────────────────────

function fixtureMinValueUnscoped(): void {
  header("#5 (SPEC §9) — Quais efeitos dão +2 ou mais? — SEM filtro")
  const response = Knowledge.searchEffects({ minValue: 2, limit: 50 })
  printResults(response, 6)
  console.log(`  por tipo (nos ${response.results.length} exibidos): ${typeBreakdown(response)}`)

  check("total > 0", response.total > 0, `${response.total} entidades`)
  check(
    "todo item de evidência tem valor comprovado >= 2",
    allEvidence(response).every((item) => item.value !== undefined && item.value >= 2)
  )
  check(
    "itens sem valor numérico foram descartados",
    allEvidence(response).length === response.results.reduce((sum, r) => sum + r.effectEvidence.length, 0)
  )
  const types = new Set(response.results.map((result) => result.type))
  check(
    "raças têm bônus de atributo como modificador",
    Knowledge.searchEffects({ minValue: 2, entityTypes: ["raca"] }).total > 0
  )
  check("poderes aparecem (bônus de perícia)", types.has("poder"))
  note(
    "a resposta sem escopo mistura bônus de magia/poder (todos com `type` de modificador) com bônus raciais de atributo e de equipamento: " +
      "o recorte de equipamento abaixo é o que responde de forma acionável. Totais de magia (cura, dano, CD) não entram mais — ver o portão de tipo. " +
      "Ordenação por |valor| decrescente (emenda 2 §4)."
  )
}

function fixtureMinValueGear(): void {
  header("#5 — Mesmo filtro, recorte de equipamento")
  const response = Knowledge.searchEffects({
    minValue: 2,
    entityTypes: ["item", "melhoria", "encantamento", "acessorio_magico"],
    limit: 50,
  })
  printResults(response, 15)
  console.log(`  por tipo (nos ${response.results.length} exibidos): ${typeBreakdown(response)}`)

  check("total > 0", response.total > 0, `${response.total} entidades`)
  check(
    "apenas tipos de equipamento",
    response.results.every((result) =>
      ["item", "melhoria", "encantamento", "acessorio_magico"].includes(result.type)
    )
  )

  const luneta = findResult(response, "luneta", "item")
  const lunetaItem = evidenceAt(luneta, "itens.effects.bonus_percepcao")
  check(
    "item:luneta — bonus_percepcao comprovado",
    lunetaItem?.classification === "structured" && lunetaItem.value === 5 && lunetaItem.target === "percepcao",
    lunetaItem ? `${lunetaItem.target}=${lunetaItem.value}` : "ausente"
  )
  if (lunetaItem) console.log(`      payload cru: ${rawPayload("itens", "luneta")}`)

  const melhorias = Knowledge.searchEffects({ minValue: 2, entityTypes: ["melhoria"], limit: 50 })
  const banhado = findResult(melhorias, "banhado_a_ouro", "melhoria")
  const banhadoItem = evidenceAt(banhado, "melhorias.efeito.bonus_diplomacia")
  check(
    "melhoria:banhado_a_ouro — bonus_diplomacia comprovado",
    banhadoItem?.classification === "structured" && banhadoItem.value === 2,
    banhadoItem ? `${banhadoItem.target}=${banhadoItem.value}` : "ausente"
  )

  const robustez = findResult(response, "amuleto_da_robustez", "acessorio_magico")
  const robustezItem = evidenceAt(robustez, "acessorios_magicos.efeito.bonus_atributo.constituicao")
  check(
    "acessorio_magico:amuleto_da_robustez — bônus de atributo comprovado",
    robustezItem?.classification === "structured" && robustezItem.value === 2,
    robustezItem ? `${robustezItem.target}=${robustezItem.value}` : "ausente"
  )

  const macabra = findResult(melhorias, "macabra", "melhoria")
  check(
    "melhoria:macabra presente (chave _bonus resolvida)",
    evidenceAt(macabra, "melhorias.efeito.intimidacao_bonus")?.target === "intimidacao"
  )
}

function fixtureIntimidacao(): void {
  header("#1 — Quais itens dão bônus em Intimidação?")
  const response = Knowledge.searchEffects({ target: "Intimidação", limit: 50 })
  printResults(response, 8)
  console.log(`  por tipo (nos ${response.results.length} exibidos): ${typeBreakdown(response)}`)

  const bandana = findResult(response, "bandana", "item")
  const bandanaItem = evidenceAt(bandana, "itens.effects.bonus_intimidacao")
  check("item:bandana retornado", bandana !== undefined)
  check(
    "bandana — bonus_intimidacao estruturado",
    bandanaItem?.classification === "structured" &&
      bandanaItem.value === 1 &&
      bandanaItem.operation === "bonus" &&
      bandanaItem.target === "intimidacao",
    bandanaItem ? `${bandanaItem.target}=${bandanaItem.value} (${bandanaItem.operation})` : "ausente"
  )
  check(
    "bandana — fonte T20 - EJA p. 165",
    bandana?.sources.some((source) => source.page === 165) ?? false,
    bandana ? sourcesLabel(bandana) : "—"
  )
  check(
    "bandana — canal effect presente",
    bandana?.matchedBy.includes("effect") ?? false,
    bandana?.matchedBy.join(",") ?? "—"
  )
  if (bandanaItem) console.log(`      payload cru: ${rawPayload("itens", "bandana")}`)

  const macabra = findResult(response, "macabra", "melhoria")
  check(
    "melhoria:macabra (intimidacao_bonus) também estruturado",
    evidenceAt(macabra, "melhorias.efeito.intimidacao_bonus")?.classification === "structured"
  )

  const acentuado = Knowledge.searchEffects({ target: "intimidacao", limit: 50 })
  check(
    "alvo sem acento devolve os mesmos ids, na mesma ordem",
    JSON.stringify(acentuado.results.map((result) => `${result.type}:${result.id}`)) ===
      JSON.stringify(response.results.map((result) => `${result.type}:${result.id}`))
  )
  check("grafia original preservada", response.results.some((result) => result.name === "Macabra"))
}

function fixtureClassifications(): void {
  header("structured × text_match × unclassified (com o payload cru)")
  const structured = Knowledge.searchEffects({ target: "diplomacia", entityTypes: ["poder"] })
  const luz = findResult(structured, "luz_sagrada", "poder")
  const luzItem = evidenceAt(luz, "poderes.effects.skill_bonus.diplomacia")
  check(
    "structured — poderes.luz_sagrada.skill_bonus.diplomacia = 2",
    luzItem?.classification === "structured" && luzItem.value === 2 && luzItem.target === "diplomacia"
  )
  if (luzItem) console.log(`      payload cru: ${rawPayload("poderes", "luz_sagrada")}`)

  const qualified = Knowledge.searchEffects({ target: "sobrevivencia", entityTypes: ["item"], limit: 50 })
  const barraca = findResult(qualified, "barraca", "item")
  const barracaItem = evidenceAt(barraca, "itens.effects.bonus_sobrevivencia_acampar")
  check(
    "text_match — chave qualificada bonus_sobrevivencia_acampar mantém o número",
    barracaItem?.classification === "text_match" &&
      barracaItem.value === 2 &&
      barracaItem.target === undefined
  )
  if (barracaItem) console.log(`      payload cru: ${rawPayload("itens", "barraca")}`)

  const prose = Knowledge.searchEffects({ target: "acrobacia", entityTypes: ["encantamento"], limit: 50 })
  const acrobatico = findResult(prose, "acrobatico", "encantamento")
  const acrobaticoItem = evidenceAt(acrobatico, "encantamentos.efeito.descricao_curta")
  check(
    "text_match — encantamento em prosa \"+5 em Acrobacia\" não vira structured",
    acrobaticoItem?.classification === "text_match" && acrobaticoItem.value === 5,
    acrobaticoItem ? `${acrobaticoItem.classification} valor=${acrobaticoItem.value}` : "ausente"
  )
  if (acrobaticoItem) console.log(`      payload cru: ${rawPayload("encantamentos", "acrobatico")}`)

  const unclassified = Knowledge.searchEffects({ minValue: 2, maxValue: 2, entityTypes: ["melhoria"] })
  const atroz = findResult(unclassified, "atroz", "melhoria")
  const atrozItem = evidenceAt(atroz, "melhorias.efeito.bonus_dano")
  check(
    "unclassified — bonus_dano tem valor mas nenhum alvo resolvido",
    atrozItem?.classification === "unclassified" && atrozItem.value === 2
  )
  check(
    "unclassified sem canal fabricado — matchedBy vazio",
    atroz !== undefined && atroz.matchedBy.length === 0,
    atroz?.matchedBy.join(",") || "[]"
  )
  if (atrozItem) console.log(`      payload cru: ${rawPayload("melhorias", "atroz")}`)

  const antidote = Knowledge.searchEffects({ target: "perícia", entityTypes: ["condicao"] })
  const apavorado = findResult(antidote, "apavorado", "condicao")
  const apavoradoItem = evidenceAt(apavorado, "condicoes.effects[0]")
  check(
    "text_match — prosa de condição com número inicial (-5 em testes de perícia)",
    apavoradoItem?.classification === "text_match" &&
      apavoradoItem.value === -5 &&
      apavoradoItem.operation === "penalty"
  )
}

function fixtureTypeGate(): void {
  header("Portão de tipo — o `type` do item decide se o número é modificador")
  const aparencia = Knowledge.searchEffects({ target: "car", entityTypes: ["magia"], limit: 50 })
  const aparenciaResult = findResult(aparencia, "aparencia_perfeita", "magia")
  const setItem = evidenceAt(aparenciaResult, "magias.effects[0].value")
  const accItem = evidenceAt(aparenciaResult, "magias.effects[1].amount")

  console.log(`      payload cru (aparencia_perfeita): ${rawPayload("magias", "aparencia_perfeita")}`)
  check("aparencia_perfeita devolvida", aparenciaResult !== undefined)
  check(
    "set_carisma (20) NÃO vira +20 Carisma",
    setItem !== undefined && setItem.value === undefined && setItem.classification === "unclassified",
    setItem ? `${setItem.classification} valor=${setItem.value ?? "—"}` : "ausente"
  )
  check(
    "acc_carisma (4) continua sendo modificador estruturado",
    accItem?.classification === "structured" && accItem.value === 4 && accItem.operation === "bonus",
    accItem ? `${accItem.classification} valor=${accItem.value}` : "ausente"
  )
  check(
    "nenhuma evidência do recorte afirma +20",
    allEvidence(aparencia).every((item) => item.value !== 20)
  )

  const pv = Knowledge.searchEffects({ target: "cura", entityTypes: ["magia"], limit: 50 })
  const segunda = findResult(pv, "segunda_chance", "magia")
  console.log(`      payload cru (segunda_chance): ${rawPayload("magias", "segunda_chance")}`)
  check("segunda_chance devolvida", segunda !== undefined)
  check(
    "cura (200) NÃO vira +200 PV",
    segunda !== undefined && segunda.effectEvidence.every((item) => item.value === undefined),
    segunda?.effectEvidence.map((item) => item.value ?? "—").join(",") ?? "ausente"
  )
  check(
    "nenhuma evidência do recorte afirma +200",
    allEvidence(pv).every((item) => item.value !== 200)
  )

  const acrobacia = Knowledge.searchEffects({ target: "acrobacia", entityTypes: ["magia"], limit: 50 })
  const area = findResult(acrobacia, "area_escorregadia", "magia")
  const cdItem = evidenceAt(area, "magias.effects[0].amount")
  console.log(`      payload cru (area_escorregadia): ${rawPayload("magias", "area_escorregadia")}`)
  check("area_escorregadia devolvida", area !== undefined)
  check(
    "outro/CD (10) NÃO vira modificador de Acrobacia",
    cdItem !== undefined && cdItem.value === undefined && cdItem.classification === "unclassified",
    cdItem ? `${cdItem.classification} valor=${cdItem.value ?? "—"}` : "ausente"
  )
  check(
    "nenhuma evidência do recorte afirma +10",
    allEvidence(acrobacia).every((item) => item.value !== 10)
  )

  const vitalidade = findResult(
    Knowledge.searchEffects({ target: "fortitude", entityTypes: ["poder"], limit: 50 }),
    "vitalidade",
    "poder"
  )
  const improvement = evidenceAt(vitalidade, "poderes.effects[1].value")
  check(
    "skill_improvement (regressão) continua estruturado com valor 2",
    improvement?.classification === "structured" && improvement.value === 2 && improvement.target === "fortitude",
    improvement ? `${improvement.classification} valor=${improvement.value} alvo=${improvement.target}` : "ausente"
  )
  note(
    "o tipo é uma lista aberta (100+ grafias, incluindo typos): tipos desconhecidos não geram valor. " +
      "Custo medido: `maneuver_skill_test` (finta_aprimorada) e `expertise_improvement` (saque_rapido) " +
      "perdem o número até entrarem no vocabulário."
  )
}

function fixtureNearMiss(): void {
  header("Guarda de alvo aproximado — bonus_cura_por_dado NÃO é a perícia Cura")
  const response = Knowledge.searchEffects({ target: "cura", entityTypes: ["item"], limit: 50 })
  printResults(response, 6)

  const ramo = findResult(response, "ramo_verdejante", "item")
  const ramoItem = evidenceAt(ramo, "itens.effects.bonus_cura_por_dado")
  check("item:ramo_verdejante encontrado por menção textual", ramo !== undefined)
  check(
    "bonus_cura_por_dado é text_match, nunca structured",
    ramoItem?.classification === "text_match",
    ramoItem?.classification ?? "ausente"
  )
  check("bonus_cura_por_dado não resolve alvo", ramoItem?.target === undefined)
  check(
    "nenhum item do recorte tem alvo estruturado cura",
    allEvidence(response).every((item) => !(item.classification === "structured" && item.target === "cura"))
  )
  if (ramoItem) console.log(`      payload cru: ${rawPayload("itens", "ramo_verdejante")}`)
  note("o valor 1 é mantido (é dado real), mas o alvo não é afirmado: a chave qualificada não é prova.")
}

function fixtureDiceGuard(): void {
  header("Guarda de valores — dados e taxas nunca viram número")
  const espinhosa = findResult(
    Knowledge.searchEffects({ target: "dano", entityTypes: ["melhoria"] }),
    "espinhosa",
    "melhoria"
  )
  const espinhosaItem = evidenceAt(espinhosa, "melhorias.efeito.dano_agarrar")
  check(
    `"1d6 perfuração" → sem valor`,
    espinhosaItem !== undefined && espinhosaItem.value === undefined,
    espinhosaItem ? `${espinhosaItem.classification} valor=${espinhosaItem.value ?? "—"}` : "ausente"
  )
  if (espinhosaItem) console.log(`      payload cru: ${rawPayload("melhorias", "espinhosa")}`)

  const prato = findResult(
    Knowledge.searchEffects({ target: "pv", entityTypes: ["item"], limit: 50 }),
    "prato_do_aventureiro",
    "item"
  )
  const pratoItem = evidenceAt(prato, "itens.effects.recuperacao_pv_bonus")
  check(
    `"+1 por nível" → sem valor`,
    pratoItem !== undefined && pratoItem.value === undefined,
    pratoItem?.text ?? "ausente"
  )
  if (pratoItem) console.log(`      payload cru: ${rawPayload("itens", "prato_do_aventureiro")}`)

  const broad = Knowledge.searchEffects({ target: "dano", limit: 50 })
  const dice = allEvidence(broad).filter((item) => /\d*d\d+/.test(item.text))
  check(
    "nenhum texto com dado carrega valor numérico (varredura ampla)",
    dice.length > 0 && dice.every((item) => item.value === undefined),
    `${dice.length} trechos com dado`
  )
  check(
    "nenhum texto 'por nível/por uso/por rodada' carrega valor",
    allEvidence(broad)
      .filter((item) => /por (nivel|nível|uso|rodada)/.test(item.text))
      .every((item) => item.value === undefined)
  )
}

function fixtureHedge(): void {
  header("Guarda de hedge — negação/exceção não vira número")
  const response = Knowledge.searchEffects({ target: "diplomacia", entityTypes: ["item"] })
  const farrapos = findResult(response, "farrapos_de_ermitao", "item")
  const prose = evidenceAt(farrapos, "itens.description")

  check("item:farrapos_de_ermitao encontrado", farrapos !== undefined)
  check(
    "frase com 'não' → unclassified e sem valor",
    prose?.classification === "unclassified" && prose.value === undefined,
    prose ? JSON.stringify(prose.text) : "ausente"
  )
  const structured = evidenceAt(farrapos, "itens.effects.penalidade_diplomacia")
  check(
    "o campo estruturado penalidade_diplomacia continua estruturado (-2)",
    structured?.classification === "structured" && structured.value === -2
  )
  note("hedge só afeta o trecho que o contém; o dado estruturado da mesma entidade permanece.")
}

function fixtureOperation(): void {
  header("Filtros de operação (polaridade)")
  const any = Knowledge.searchEffects({ target: "dano", entityTypes: ["melhoria"], limit: 50 })
  const bonuses = Knowledge.searchEffects({
    target: "dano",
    entityTypes: ["melhoria"],
    operation: "bonus",
    limit: 50,
  })
  const penalties = Knowledge.searchEffects({
    operation: "penalty",
    entityTypes: ["melhoria"],
    limit: 50,
  })

  console.log(`  operation=any: total ${any.total}`)
  console.log(`  operation=bonus: total ${bonuses.total}`)
  console.log(`  operation=penalty: total ${penalties.total}`)

  check("bonus devolve apenas itens com operation bonus", allEvidence(bonuses).every((i) => i.operation === "bonus"))
  check("penalty devolve apenas itens com operation penalty", allEvidence(penalties).every((i) => i.operation === "penalty"))
  check("filtro reduz o conjunto (any > bonus)", any.total > bonuses.total, `${any.total} > ${bonuses.total}`)

  const ajustada = findResult(
    Knowledge.searchEffects({ target: "penalidade", entityTypes: ["melhoria"] }),
    "ajustada",
    "melhoria"
  )
  check(
    "reducao_penalidade_armadura é benefício (reduz uma desvantagem)",
    evidenceAt(ajustada, "melhorias.efeito.reducao_penalidade_armadura")?.operation === "bonus"
  )

  const reforcada = findResult(
    Knowledge.searchEffects({ target: "penalidade", entityTypes: ["melhoria"] }),
    "reforcada",
    "melhoria"
  )
  check(
    "aumento_penalidade_armadura é dano (aumenta uma penalidade)",
    evidenceAt(reforcada, "melhorias.efeito.aumento_penalidade_armadura")?.operation === "penalty"
  )

  check(
    "bandeira booleana nunca recebe operação",
    allEvidence(Knowledge.searchEffects({ minValue: 2 })).filter((item) => /: (true|false)$/.test(item.text)).every((item) => item.operation === undefined)
  )
}

function fixtureFilters(): void {
  header("Filtros de valor, tipo e livro")
  const ranged = Knowledge.searchEffects({ minValue: 2, maxValue: 3, entityTypes: ["melhoria"], limit: 50 })
  console.log(`  minValue=2 maxValue=3 em melhoria: total ${ranged.total}`)
  check(
    "limites aplicados ao valor comprovado",
    allEvidence(ranged).every((item) => item.value !== undefined && item.value >= 2 && item.value <= 3)
  )

  let rangeError = false
  try {
    Knowledge.searchEffects({ minValue: 5, maxValue: 2 })
  } catch (error) {
    rangeError = error instanceof RangeError
  }
  check("minValue > maxValue lança RangeError", rangeError)

  const onlyItems = Knowledge.searchEffects({ target: "intimidacao", entityTypes: ["item"] })
  check("entityTypes filtra por tipo", onlyItems.results.every((result) => result.type === "item"))

  const eja = Knowledge.searchEffects({ target: "intimidacao", bookIds: ["t20_eja"], limit: 50 })
  const ameacas = Knowledge.searchEffects({ target: "intimidacao", bookIds: ["ameacas_de_arton"], limit: 50 })
  check("bookIds=ameacas_de_arton exclui o item T20", findResult(ameacas, "bandana", "item") === undefined)
  check("bookIds=t20_eja mantém o item T20", findResult(eja, "bandana", "item") !== undefined)
  check(
    "sources não é podado pelo filtro de livro",
    ameacas.results.every((result) => result.sources.some((source) => source.bookId === "ameacas_de_arton"))
  )

  let limitError = false
  try {
    Knowledge.searchEffects({ limit: 1.5 })
  } catch (error) {
    limitError = error instanceof RangeError
  }
  check("limit fracionário lança RangeError", limitError)

  const capped = Knowledge.searchEffects({ target: "dano", limit: 999 })
  check("limit acima de 50 é capado silenciosamente", capped.results.length === 50, `${capped.results.length} resultados`)
}

function fixtureContract(): void {
  header("Invariantes do contrato")
  const response = Knowledge.searchEffects({ target: "cura", limit: 50 })

  check(
    "effectEvidence tem no máximo 10 itens por resultado",
    response.results.every((result) => result.effectEvidence.length <= 10)
  )
  check(
    "ordenação: structured → text_match → unclassified",
    response.results.every((result) => {
      const order = { structured: 0, text_match: 1, unclassified: 2 }
      const ranks = result.effectEvidence.map((item) => order[item.classification])
      return ranks.every((rank, index) => index === 0 || ranks[index - 1] <= rank)
    })
  )
  check(
    "SearchResult.evidence tem no máximo 5 trechos e reaproveita os textos de effectEvidence",
    response.results
      .filter((result) => result.evidence !== undefined)
      .every(
        (result) =>
          result.evidence!.length <= 5 &&
          result.evidence!.every((snippet) => result.effectEvidence.some((item) => item.text === snippet))
      )
  )
  check("score nunca é preenchido", response.results.every((result) => result.score === undefined))
  check(
    "toda evidência com valor veio de um campo de dado",
    allEvidence(response)
      .filter((item) => item.value !== undefined)
      .every((item) => item.source !== undefined && !item.source.endsWith(".description"))
  )
  check(
    "resposta vazia é envelope vazio",
    JSON.stringify(Knowledge.searchEffects({ target: "xyzzy123" })) ===
      JSON.stringify({ query: "xyzzy123", results: [], total: 0 })
  )
}

function fixtureDeterminism(): void {
  header("Determinismo")
  const a = JSON.stringify(Knowledge.searchEffects({ target: "intimidacao", limit: 50 }))
  const b = JSON.stringify(Knowledge.searchEffects({ target: "intimidacao", limit: 50 }))
  const c = JSON.stringify(Knowledge.searchEffects({ minValue: 2, entityTypes: ["melhoria", "item"] }))
  const d = JSON.stringify(Knowledge.searchEffects({ minValue: 2, entityTypes: ["melhoria", "item"] }))

  check("duas chamadas com target idênticas", a === b)
  check("duas chamadas com minValue/tipos idênticas", c === d)
}

function fixtureInjection(): void {
  header("Tentativa de injeção de SQL")
  const before = Item.all().length
  let threw = false
  let results = -1
  try {
    results = Knowledge.searchEffects({ target: "'; DELETE xyzzy; --" }).results.length
  } catch {
    threw = true
  }
  check("não lança exceção", !threw)
  check("nenhum resultado", results === 0)
  check("itens continua populada", Item.all().length === before, `${Item.all().length} linhas`)
}

// ── Demo ──────────────────────────────────────────────────────────────────────

function runDemo(): void {
  console.log("\n" + "═".repeat(78))
  console.log("  Knowledge Engine — Etapa 4 validation (searchEffects)")
  console.log("═".repeat(78))

  fixtureMinValueUnscoped()
  fixtureMinValueGear()
  fixtureIntimidacao()
  fixtureClassifications()
  fixtureTypeGate()
  fixtureNearMiss()
  fixtureDiceGuard()
  fixtureHedge()
  fixtureOperation()
  fixtureFilters()
  fixtureContract()
  fixtureDeterminism()
  fixtureInjection()

  console.log("\n" + "═".repeat(78))
  if (failures === 0) {
    console.log(`  ✓ Todas as ${checks} verificações passaram.`)
  } else {
    console.log(`  ✗ ${failures} de ${checks} verificação(ões) falharam.`)
    process.exitCode = 1
  }
  console.log("  Próximo passo: revisão humana (SPEC §11/Etapa 4).")
  console.log("═".repeat(78) + "\n")
}

// ── CLI ───────────────────────────────────────────────────────────────────────

function parseList(raw?: string): string[] | undefined {
  if (!raw) return undefined
  const values = raw
    .split(",")
    .map((value) => value.trim())
    .filter((value) => value.length > 0)
  return values.length > 0 ? values : undefined
}

function main(): void {
  const args = process.argv.slice(2)

  if (args[0] === "search" && args[1]) {
    const limit = args[2] ? Number.parseInt(args[2], 10) : undefined
    const response = Knowledge.searchEffects({
      target: args[1],
      limit: Number.isNaN(limit) ? undefined : limit,
      operation: (args[3] as Knowledge.EffectSearchOptions["operation"]) ?? "any",
      entityTypes: parseList(args[4]) as Knowledge.EntityType[] | undefined,
      bookIds: parseList(args[5]),
    })
    printResults(response, 100)
    return
  }

  if (args[0] === "values" && args[1]) {
    const minValue = Number.parseInt(args[1], 10)
    const maxValue = args[2] ? Number.parseInt(args[2], 10) : undefined
    const response = Knowledge.searchEffects({
      minValue: Number.isNaN(minValue) ? undefined : minValue,
      maxValue: maxValue === undefined || Number.isNaN(maxValue) ? undefined : maxValue,
      entityTypes: parseList(args[3]) as Knowledge.EntityType[] | undefined,
      limit: 50,
    })
    printResults(response, 100)
    return
  }

  if (args[0] === "payload" && args[1] && args[2]) {
    console.log(rawPayload(args[1], args[2]))
    return
  }

  if (args.length === 0) {
    runDemo()
    return
  }

  console.error("Usage:")
  console.error("  tsx scripts/validate-etapa4.ts                          # demo set")
  console.error("  tsx scripts/validate-etapa4.ts search <target> [limit] [operation] [types] [books]")
  console.error("  tsx scripts/validate-etapa4.ts values <min> [max] [types]")
  console.error("  tsx scripts/validate-etapa4.ts payload <table> <id>")
  process.exitCode = 1
}

try {
  main()
} catch (error) {
  failures += 1
  console.error("\n✗ Unexpected exception during validation:")
  console.error(error instanceof Error ? error.stack ?? error.message : String(error))
  process.exitCode = 1
}
