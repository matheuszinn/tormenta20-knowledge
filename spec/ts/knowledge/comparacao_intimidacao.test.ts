import { describe, it, expect } from "vitest"
import { searchEffects } from "../../../src/ts/knowledge/effects.js"
import { getEntity } from "../../../src/ts/knowledge/search.js"
import { Poder } from "../../../src/ts/models/poder.js"
import { Origem } from "../../../src/ts/models/origem.js"

// Faltas achadas ao comparar a busca por "Intimidação" com outra base pública
// (2026-12-26). Cada caso trava a correção no dado seedado.

describe("faltas da comparação de Intimidação", () => {
  it("as quatro magias de Deuses de Arton existem, com livro e página impressa", () => {
    for (const id of ["toque_de_megalokk", "traicao_da_lamina", "traicao_magica", "voz_da_razao"]) {
      const magia = getEntity({ id, type: "magia" })
      expect(magia, id).not.toBeNull()
      expect(magia!.sources[0], id).toMatchObject({ bookId: "deuses_de_arton", page: 65 })
    }
  })

  it("Voz da Razão e Toque de Megalokk dão +5 em Intimidação, provado no dado", () => {
    const response = searchEffects({ target: "Intimidação", operation: "bonus", entityTypes: ["magia"], limit: 50 })
    for (const id of ["voz_da_razao", "toque_de_megalokk"]) {
      const result = response.results.find((candidate) => candidate.id === id)
      expect(result, id).toBeDefined()
      expect(
        result!.effectEvidence.some(
          (item) => item.classification === "structured" && item.target === "intimidacao" && item.value === 5
        ),
        id
      ).toBe(true)
    }
    // A penalidade de Toque de Megalokk nas demais perícias de Carisma não vira "-5 Carisma".
    const carisma = searchEffects({ target: "Carisma", entityTypes: ["magia"], limit: 50 })
    const toque = carisma.results.find((candidate) => candidate.id === "toque_de_megalokk")
    expect(toque?.effectEvidence.some((item) => item.classification === "structured") ?? false).toBe(false)
  })

  it("todo poder de origem é do mesmo livro que a origem que o concede", () => {
    const origins = new Map(Origem.all().map((origem) => [origem.id, origem.livroId ?? "t20_eja"]))
    const wrong = Poder.all()
      .filter((poder) => poder.originId && origins.has(poder.originId))
      .filter((poder) => (poder.livroId ?? "t20_eja") !== origins.get(poder.originId!))
      .map((poder) => poder.id)
    expect(wrong).toEqual([])
    expect(getEntity({ id: "disciplina_carceraria", type: "poder" })!.sources[0]?.bookId).toBe("herois_de_arton")
  })
})
