import { describe, it, expect } from "vitest"
import { mapArma, mapItem, mapMelhoria } from "../../src/ts/seeder.js"

describe("seeder mappers", () => {
  describe("mapArma", () => {
    it("merges habilidades and especial string into properties", () => {
      const row = mapArma({
        id: "adaga",
        name: "Adaga",
        proficiencia: "simples",
        habilidades: ["dupla"],
        especial: "leve",
      })
      expect(row.properties).toEqual(["dupla", "leve"])
    })

    it("still includes especial when habilidades is absent", () => {
      const row = mapArma({
        id: "adaga",
        name: "Adaga",
        proficiencia: "simples",
        especial: "dupla",
      })
      expect(row.properties).toEqual(["dupla"])
    })

    it("keeps an object especial alongside array habilidades", () => {
      // Real armas JSON stores `especial` as an object, not a string.
      const row = mapArma({
        id: "adaga",
        name: "Adaga",
        proficiencia: "simples",
        habilidades: ["dupla"],
        especial: { ocultar_bonus: 5 },
      })
      expect(row.properties).toEqual(["dupla", { ocultar_bonus: 5 }])
    })
  })

  describe("mapItem", () => {
    it("falls back to efeito when effects is missing", () => {
      const row = mapItem({
        id: "gorad_quente",
        name: "Gorad Quente",
        efeito: { pm_temporarios: 2 },
      })
      expect(row.effects).toEqual({ pm_temporarios: 2 })
    })

    it("prefers effects over efeito when both are present", () => {
      const row = mapItem({
        id: "item",
        name: "Item",
        effects: { from_effects: true },
        efeito: { from_efeito: true },
      })
      expect(row.effects).toEqual({ from_effects: true })
    })

    it("merges a parceiro block into effects.parceiro", () => {
      const row = mapItem({
        id: "cavalo",
        name: "Cavalo",
        efeito: { nota: "x" },
        parceiro: { tipo: ["montaria"] },
      })
      const effects = row.effects as Record<string, unknown>
      expect(effects.parceiro).toEqual({ tipo: ["montaria"] })
      expect(effects.nota).toBe("x")
    })
  })

  describe("mapMelhoria", () => {
    it("keeps our efeito in its own column", () => {
      const row = mapMelhoria({
        id: "reforcada",
        name: "Reforçada",
        efeito: { bonus_defesa: 1 },
      })
      expect(row.efeito).toEqual({ bonus_defesa: 1 })
      expect(row.effects).toEqual([])
    })

    it("keeps the upstream typed effects when efeito is missing", () => {
      const row = mapMelhoria({
        id: "melhoria",
        name: "Melhoria",
        effects: [{ type: "bonus_defesa", value: 1 }],
      })
      expect(row.efeito).toEqual({})
      expect(row.effects).toEqual([{ type: "bonus_defesa", value: 1 }])
    })

    it("never merges the two when both are present", () => {
      const row = mapMelhoria({
        id: "melhoria",
        name: "Melhoria",
        efeito: { from_efeito: true },
        effects: [{ type: "from_effects" }],
      })
      expect(row.efeito).toEqual({ from_efeito: true })
      expect(row.effects).toEqual([{ type: "from_effects" }])
    })
  })
})
