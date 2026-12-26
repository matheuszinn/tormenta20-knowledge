import { describe, it, expect } from "vitest"
import { getEntity, searchEffects, searchKnowledge } from "../../../src/ts/knowledge/index.js"
import { TABLE_TO_ENTITY_TYPE } from "../../../src/ts/knowledge/entity.js"
import { USABLE_ENTITY_TYPES } from "../../../src/ts/mcp/validate.js"

/** Tabelas que vieram do upstream e viraram tipos da busca. */
describe("knowledge — tipos vindos do upstream", () => {
  const samples: Array<[type: Parameters<typeof getEntity>[0]["type"], id: string, field: string]> = [
    ["criatura", "diabrete", "ataques"],
    ["distincao", "amazona", "marca_nome"],
    ["classe_variante", "burgues", "base_class_id"],
    ["complicacao", "arcanista_de_rotina", "effects"],
    ["arma_magica_especifica", "arco_das_sombras", "base_weapon"],
    ["armadura_magica_especifica", "armadura_do_dragao_anciao", "base_item"],
    ["esoterico_magico", "relogio_do_arcanista", "categoria"],
    ["item_liturgico", "alabarda_da_coragem", "deities"],
    ["artefato", "armadura_de_cranio_negro", "effects"],
    ["base_tipo", "esconderijo", "effects"],
    ["comodo", "armorial", "effects"],
    ["mobilia", "banheira", "comodo_alvo"],
    ["construcao_dominio", "altar", "prerequisito"],
  ]

  it.each(samples)("%s: get_entity e search_knowledge encontram %s", (type, id, field) => {
    const entity = getEntity({ id, type })
    expect(entity?.type).toBe(type)
    expect(entity?.fields).toHaveProperty(field)

    const found = searchKnowledge({ query: entity!.name, types: [type!], limit: 5 })
    expect(found.results.map((result) => result.id)).toContain(id)
  })

  it("o MCP aceita exatamente os tipos que a busca conhece", () => {
    expect([...USABLE_ENTITY_TYPES].sort()).toEqual(Object.values(TABLE_TO_ENTITY_TYPE).sort())
  })

  it("sem índice remissivo, a fonte é o livro do registro, sem página", () => {
    expect(getEntity({ id: "arco_das_sombras" })?.sources).toEqual([
      {
        bookId: "herois_de_arton",
        bookName: "Heróis de Arton",
        bookAbbreviation: "T20 - Heróis",
        formatted: "T20 - Heróis",
      },
    ])
  })

  it("`livro_id` padrão sem índice não vira fonte inventada", () => {
    const orphans = searchKnowledge({ query: "arma", bookIds: ["t20_eja"], limit: 50 }).results
    for (const result of orphans) {
      expect(result.sources.some((s) => s.bookId === "t20_eja" && s.page !== undefined)).toBe(true)
    }
  })

  it("o filtro por livro alcança registros sem índice", () => {
    const response = searchKnowledge({ query: "arco", bookIds: ["herois_de_arton"], limit: 50 })
    expect(response.results.map((result) => result.id)).toContain("arco_das_sombras")
  })

  it("efeitos tipados em português provam alvo, valor e polaridade", () => {
    const response = searchEffects({ target: "Jogatina", entityTypes: ["artefato"] })
    expect(response.results[0]?.id).toBe("baralho_do_caos")
    expect(response.results[0]?.effectEvidence[0]).toMatchObject({
      classification: "structured",
      value: 10,
      operation: "bonus",
      target: "jogatina",
    })

    const penalties = searchEffects({ entityTypes: ["complicacao"], operation: "penalty", limit: 50 })
    expect(penalties.total).toBeGreaterThan(20)
    for (const result of penalties.results) {
      for (const evidence of result.effectEvidence) expect(evidence.value ?? -1).toBeLessThan(0)
    }
  })

  it("PV do escudo descreve o escudo, não é bônus de PV", () => {
    const response = searchEffects({ target: "pv", entityTypes: ["escudo"], limit: 50 })
    for (const result of response.results) {
      for (const evidence of result.effectEvidence) {
        if (evidence.source?.endsWith(".pv")) expect(evidence.value).toBeUndefined()
      }
    }
  })
})
