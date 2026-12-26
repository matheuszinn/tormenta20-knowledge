import { describe, it, expect } from "vitest"
import {
  searchEffects,
  type EffectEvidence,
  type EffectSearchOptions,
  type EffectSearchResponse,
  type EffectSearchResult,
} from "../../../src/ts/knowledge/effects.js"
import { Item } from "../../../src/ts/models/item.js"
import { Melhoria } from "../../../src/ts/models/melhoria.js"

const key = (result: { type: string; id: string }) => `${result.type}:${result.id}`

const findResult = (
  response: EffectSearchResponse,
  id: string,
  type?: string
): EffectSearchResult | undefined =>
  response.results.find((result) => result.id === id && (type === undefined || result.type === type))

const evidenceAt = (result: EffectSearchResult, source: string): EffectEvidence | undefined =>
  result.effectEvidence.find((item) => item.source === source)

/** Every page of a query: broad targets have more matches than the 50 cap. */
const searchAll = (options: EffectSearchOptions): EffectSearchResponse => {
  const first = searchEffects({ ...options, limit: 50 })
  const results = [...first.results]
  while (results.length < first.total) {
    results.push(...searchEffects({ ...options, limit: 50, offset: results.length }).results)
  }
  return { ...first, results }
}

/** Every evidence item of every result. */
const allEvidence = (response: EffectSearchResponse): EffectEvidence[] =>
  response.results.flatMap((result) => result.effectEvidence)

const RANK = { structured: 0, text_match: 1, unclassified: 2 } as const

describe("knowledge/searchEffects", () => {
  describe("input validation", () => {
    it("rejects empty and whitespace-only targets with RangeError", () => {
      expect(() => searchEffects({ target: "" })).toThrow(RangeError)
      expect(() => searchEffects({ target: "   " })).toThrow(RangeError)
      expect(() => searchEffects({ target: "\n\t" })).toThrow(RangeError)
    })

    it("names searchEffects in the target validation error", () => {
      expect(() => searchEffects({ target: " " })).toThrow(/searchEffects/)
    })

    it("rejects a non-string target", () => {
      expect(() => searchEffects({ target: 42 as unknown as string })).toThrow(RangeError)
    })

    it("rejects an unknown operation", () => {
      expect(() =>
        searchEffects({ operation: "malus" as unknown as "bonus" })
      ).toThrow(RangeError)
      expect(() => searchEffects({ operation: "malus" as unknown as "bonus" })).toThrow(/operation/)
    })

    it("rejects minValue greater than maxValue", () => {
      expect(() => searchEffects({ minValue: 5, maxValue: 2 })).toThrow(RangeError)
    })

    it("rejects non-finite bounds", () => {
      expect(() => searchEffects({ minValue: Number.NaN })).toThrow(RangeError)
      expect(() => searchEffects({ maxValue: Number.POSITIVE_INFINITY })).toThrow(RangeError)
      expect(() => searchEffects({ minValue: "2" as unknown as number })).toThrow(RangeError)
    })

    it("rejects negative, fractional and non-finite limits", () => {
      expect(() => searchEffects({ target: "dano", limit: -1 })).toThrow(RangeError)
      expect(() => searchEffects({ target: "dano", limit: 1.5 })).toThrow(RangeError)
      expect(() => searchEffects({ target: "dano", limit: Number.NaN })).toThrow(RangeError)
      expect(() => searchEffects({ target: "dano", limit: Number.POSITIVE_INFINITY })).toThrow(
        RangeError
      )
    })

    it("defaults limit to 10", () => {
      const response = searchEffects({ target: "dano" })
      expect(response.results).toHaveLength(10)
      expect(response.total).toBeGreaterThan(10)
    })

    it("caps an oversized limit at 50 instead of failing", () => {
      const response = searchEffects({ target: "dano", limit: 999 })
      expect(response.results).toHaveLength(50)
      expect(response.total).toBeGreaterThan(50)
    })

    it("echoes the requested target as query and keeps its original spelling", () => {
      expect(searchEffects({ target: "Intimidação" }).query).toBe("Intimidação")
      expect(searchEffects({ minValue: 2 }).query).toBe("")
    })
  })

  describe("structured extraction", () => {
    it("classifies itens.bandana as structured for Intimidação", () => {
      const response = searchEffects({ target: "Intimidação", entityTypes: ["item"] })
      const bandana = findResult(response, "bandana", "item")

      expect(bandana).toBeDefined()
      const evidence = evidenceAt(bandana!, "itens.effects.bonus_intimidacao")
      expect(evidence).toEqual({
        text: "bonus_intimidacao: 1",
        classification: "structured",
        source: "itens.effects.bonus_intimidacao",
        value: 1,
        operation: "bonus",
        target: "intimidacao",
      })
      expect(bandana?.matchedBy).toContain("effect")
      expect(bandana?.sources.some((source) => source.page === 165)).toBe(true)
    })

    it("keeps the proven value identical to the raw payload (no invented numbers)", () => {
      const raw = Item.find("bandana")?.effects as Record<string, unknown>
      const response = searchEffects({ target: "intimidacao", entityTypes: ["item"] })
      const evidence = evidenceAt(findResult(response, "bandana", "item")!, "itens.effects.bonus_intimidacao")

      expect(raw["bonus_intimidacao"]).toBe(1)
      expect(evidence?.value).toBe(raw["bonus_intimidacao"])
    })

    it("extracts a nested skill_bonus object (poderes.luz_sagrada)", () => {
      const response = searchAll({ target: "diplomacia" })
      const luz = findResult(response, "luz_sagrada", "poder")

      expect(luz).toBeDefined()
      const evidence = evidenceAt(luz!, "poderes.effects.skill_bonus.diplomacia")
      expect(evidence).toMatchObject({
        classification: "structured",
        value: 2,
        operation: "bonus",
        target: "diplomacia",
      })

      const intuicao = evidenceAt(
        findResult(searchAll({ target: "intuicao" }), "luz_sagrada", "poder")!,
        "poderes.effects.skill_bonus.intuicao"
      )
      expect(intuicao).toMatchObject({ classification: "structured", value: 2, target: "intuicao" })
    })

    it("extracts an array skill_bonus (poderes.sentidos_elficos)", () => {
      const response = searchEffects({ target: "misticismo" })
      const sentidos = findResult(response, "sentidos_elficos", "poder")

      expect(sentidos).toBeDefined()
      const evidence = evidenceAt(sentidos!, "poderes.effects.skill_bonus[0].value")
      expect(evidence).toEqual({
        text: "value: 2",
        classification: "structured",
        source: "poderes.effects.skill_bonus[0].value",
        value: 2,
        operation: "bonus",
        target: "misticismo",
      })
      // the `skill` field itself became the element's target (rule 3)
      expect(evidenceAt(sentidos!, "poderes.effects.skill_bonus[0].skill")).toMatchObject({
        classification: "text_match",
        text: "misticismo",
      })
    })

    it("resolves the skill from a nested bonus_pericia key", () => {
      const response = searchEffects({ target: "furtividade", entityTypes: ["acessorio_magico"] })
      const manto = findResult(response, "manto_do_morcego", "acessorio_magico")

      expect(manto).toBeDefined()
      expect(evidenceAt(manto!, "acessorios_magicos.efeito.bonus_pericia.furtividade")).toMatchObject(
        { classification: "structured", value: 5, target: "furtividade", operation: "bonus" }
      )
    })

    it("reads a magia attribute/amount pair whose amount is not a plain number", () => {
      const response = searchEffects({ target: "pv", entityTypes: ["magia"] })
      const abencoar = findResult(response, "abencoar_alimentos", "magia")

      expect(abencoar).toBeDefined()
      const evidence = evidenceAt(abencoar!, "magias.effects[0].amount")
      expect(evidence).toMatchObject({ text: "5,1", classification: "text_match", target: "pv" })
      expect(evidence?.value).toBeUndefined()
    })

    it("reads a magia attribute/amount pair whose amount is a plain integer", () => {
      const response = searchEffects({ target: "diplomacia", entityTypes: ["magia"] })
      const enfeiticar = findResult(response, "enfeiticar", "magia")

      expect(enfeiticar).toBeDefined()
      expect(evidenceAt(enfeiticar!, "magias.effects[0].amount")).toMatchObject({
        text: "+10",
        classification: "structured",
        value: 10,
        target: "diplomacia",
        operation: "bonus",
      })
    })

    it("extracts a leading negative number from condicoes prose as text_match", () => {
      const response = searchEffects({ target: "perícia", entityTypes: ["condicao"] })
      const apavorado = findResult(response, "apavorado", "condicao")

      expect(apavorado).toBeDefined()
      expect(evidenceAt(apavorado!, "condicoes.effects[0]")).toEqual({
        text: "-5 em testes de perícia",
        classification: "text_match",
        source: "condicoes.effects[0]",
        value: -5,
        operation: "penalty",
      })
    })

    it("resolves race attribute bonuses, including negative ones", () => {
      const response = searchEffects({ target: "constituicao", entityTypes: ["raca"] })
      expect(evidenceAt(findResult(response, "anao", "raca")!, "racas.attribute_bonuses.constituicao")).toMatchObject(
        { classification: "structured", value: 2, target: "constituicao", operation: "bonus" }
      )

      const negative = searchEffects({
        target: "destreza",
        entityTypes: ["raca"],
        maxValue: -1,
      })
      const anao = findResult(negative, "anao", "raca")
      expect(anao).toBeDefined()
      expect(evidenceAt(anao!, "racas.attribute_bonuses.destreza")).toMatchObject({
        classification: "structured",
        value: -1,
        target: "destreza",
        operation: "penalty",
      })
    })
  })

  describe("value extraction guards", () => {
    it("never turns a dice roll into a number", () => {
      const espinhosa = findResult(
        searchEffects({ target: "dano", entityTypes: ["melhoria"] }),
        "espinhosa",
        "melhoria"
      )
      expect(espinhosa).toBeDefined()
      const evidence = evidenceAt(espinhosa!, "melhorias.efeito.dano_agarrar")
      expect(evidence).toMatchObject({ text: "1d6 perfuração", classification: "text_match" })
      expect(evidence?.value).toBeUndefined()
    })

    it("never turns a per-level rate into a number", () => {
      const prato = findResult(
        searchEffects({ target: "pv", entityTypes: ["item"], limit: 50 }),
        "prato_do_aventureiro",
        "item"
      )
      expect(prato).toBeDefined()
      const evidence = evidenceAt(prato!, "itens.effects.recuperacao_pv_bonus")
      expect(evidence).toMatchObject({ text: "+1 por nível", classification: "text_match" })
      expect(evidence?.value).toBeUndefined()
    })

    it("never attaches a value to a dice-shaped text anywhere in a broad response", () => {
      const response = searchEffects({ target: "dano", limit: 50 })
      const withDice = allEvidence(response).filter((item) => /\d*d\d+/.test(item.text))
      expect(withDice.length).toBeGreaterThan(0)
      for (const item of withDice) expect(item.value).toBeUndefined()
    })

    it("keeps en-dash prose values undefined (the sign is not a plain hyphen)", () => {
      const response = searchEffects({ target: "perícia", entityTypes: ["condicao"] })
      const abalado = findResult(response, "abalado", "condicao")
      const prose = evidenceAt(abalado!, "condicoes.description")
      expect(prose?.classification).toBe("text_match")
      expect(prose?.value).toBeUndefined()
    })
  })

  describe("operation (polarity)", () => {
    it("treats a reduction of a drawback as a benefit", () => {
      const response = searchEffects({ target: "penalidade", entityTypes: ["melhoria"] })
      const ajustada = findResult(response, "ajustada", "melhoria")

      expect(ajustada).toBeDefined()
      expect(evidenceAt(ajustada!, "melhorias.efeito.reducao_penalidade_armadura")).toMatchObject({
        value: 1,
        operation: "bonus",
        text: "reducao_penalidade_armadura: 1",
      })
    })

    it("treats an increase of a penalty as harm", () => {
      const response = searchEffects({ target: "penalidade", entityTypes: ["melhoria"] })
      expect(evidenceAt(findResult(response, "reforcada", "melhoria")!, "melhorias.efeito.aumento_penalidade_armadura")).toMatchObject(
        { operation: "penalty", value: 1 }
      )
    })

    it("treats a negative numeric value as harm", () => {
      const response = searchEffects({ target: "diplomacia", entityTypes: ["item"] })
      expect(evidenceAt(findResult(response, "farrapos_de_ermitao", "item")!, "itens.effects.penalidade_diplomacia")).toMatchObject(
        { value: -2, operation: "penalty", classification: "structured" }
      )
    })

    it("treats a positive numeric value as a benefit", () => {
      const response = searchEffects({ target: "intimidacao", entityTypes: ["material_especial"] })
      expect(evidenceAt(findResult(response, "osso_de_megalokk", "material_especial")!, "materiais_especiais.effects.armadura.intimidacao")).toMatchObject(
        { value: 2, operation: "bonus" }
      )
    })

    it("never gives a boolean flag an operation", () => {
      const response = searchEffects({ minValue: 2 })
      const booleans = allEvidence(response).filter((item) => /: (true|false)$/.test(item.text))
      for (const item of booleans) expect(item.operation).toBeUndefined()
    })

    it("drops items without a resolved operation when an operation is requested", () => {
      const anyOperation = searchEffects({ target: "dano", entityTypes: ["melhoria"], limit: 50 })
      const bonuses = searchEffects({
        target: "dano",
        entityTypes: ["melhoria"],
        operation: "bonus",
        limit: 50,
      })
      const penalties = searchEffects({ operation: "penalty", entityTypes: ["melhoria"], limit: 50 })

      expect(bonuses.total).toBeGreaterThan(0)
      for (const item of allEvidence(bonuses)) expect(item.operation).toBe("bonus")
      for (const item of allEvidence(penalties)) expect(item.operation).toBe("penalty")

      // `espinhosa` only carries a dice bonus: no resolved operation → dropped
      expect(findResult(anyOperation, "espinhosa")).toBeDefined()
      expect(findResult(bonuses, "espinhosa")).toBeUndefined()
      expect(bonuses.total).toBeLessThan(anyOperation.total)
    })

    it("keeps neutral items as evidence but never under a specific operation", () => {
      const response = searchEffects({ target: "acrobacia", entityTypes: ["magia"] })
      const area = findResult(response, "area_escorregadia", "magia")
      expect(area).toBeDefined()
      // `outro` is a non-modifier type: the CD 10 stays as unclassified evidence,
      // without a number (see the type-gate suite below).
      expect(evidenceAt(area!, "magias.effects[0].amount")).toMatchObject({
        classification: "unclassified",
        operation: "neutral",
        target: "acrobacia",
      })
      expect(evidenceAt(area!, "magias.effects[0].amount")?.value).toBeUndefined()

      const bonuses = searchEffects({ target: "acrobacia", entityTypes: ["magia"], operation: "bonus" })
      expect(findResult(bonuses, "area_escorregadia")).toBeUndefined()
    })
  })

  describe("skill modifiers in a list or in an object", () => {
    it("gives the value to every skill of a `skill` list", () => {
      // voz_poderosa: {"type": "skill_improvement", "value": 2, "skill": ["diplomacia", "intimidacao"]}
      for (const [target, skill] of [
        ["Intimidação", "intimidacao"],
        ["Diplomacia", "diplomacia"],
      ] as const) {
        const voz = findResult(searchAll({ target, entityTypes: ["poder"] }), "voz_poderosa")
        expect(voz, target).toBeDefined()
        expect(evidenceAt(voz!, "poderes.effects[0].value"), target).toMatchObject({
          classification: "structured",
          value: 2,
          operation: "bonus",
          target: skill,
        })
      }
      const bonus = searchAll({ target: "Intimidação", operation: "bonus", entityTypes: ["poder"] })
      expect(findResult(bonus, "voz_poderosa")).toBeDefined()
    })

    it("reads `skill_improvement` written as an object", () => {
      // pequeno_mas_nao_metade: "effects": {"skill_improvement": {"skill": "intimidacao", "value": 2}}
      const response = searchAll({ target: "Intimidação", operation: "bonus", entityTypes: ["poder"] })
      const nezumi = findResult(response, "pequeno_mas_nao_metade")
      expect(nezumi).toBeDefined()
      expect(evidenceAt(nezumi!, "poderes.effects.skill_improvement.value")).toMatchObject({
        classification: "structured",
        value: 2,
        operation: "bonus",
        target: "intimidacao",
      })
    })

    it("does not read a saving throw or an avoided penalty as a modifier", () => {
      // evita_penalidade: {"pericia": "cura", "penalidade_sem_item": -5} removes a penalty.
      const cura = searchAll({ target: "cura", entityTypes: ["item"] })
      expect(
        allEvidence(cura).some((item) => item.classification === "structured" && item.target === "cura")
      ).toBe(false)
      // magias.resistance: {"skill": "vontade", …} is a saving throw, never "+N Vontade".
      const vontade = searchAll({ target: "Vontade", entityTypes: ["magia"] })
      expect(
        allEvidence(vontade).some(
          (item) => item.source?.startsWith("magias.resistance") === true && item.classification === "structured"
        )
      ).toBe(false)
    })
  })

  describe("target resolution", () => {
    it("does not resolve a near-miss key to the Cura skill", () => {
      const response = searchEffects({ target: "cura", entityTypes: ["item"] })
      const ramo = findResult(response, "ramo_verdejante", "item")

      expect(ramo).toBeDefined()
      const evidence = evidenceAt(ramo!, "itens.effects.bonus_cura_por_dado")
      expect(evidence).toMatchObject({ classification: "text_match", value: 1 })
      expect(evidence?.target).toBeUndefined()
      expect(
        allEvidence(response).some(
          (item) => item.classification === "structured" && item.target === "cura"
        )
      ).toBe(false)
    })

    it("keeps a qualified key as text_match, preserving the number", () => {
      const response = searchEffects({ target: "sobrevivencia", entityTypes: ["item"], limit: 50 })
      const barraca = findResult(response, "barraca", "item")

      expect(barraca).toBeDefined()
      const evidence = evidenceAt(barraca!, "itens.effects.bonus_sobrevivencia_acampar")
      expect(evidence).toMatchObject({ text: "bonus_sobrevivencia_acampar: 2", classification: "text_match", value: 2 })
      expect(evidence?.target).toBeUndefined()
    })

    it("accepts accented, unaccented and differently-cased targets identically", () => {
      const accented = searchEffects({ target: "Intimidação", limit: 50 })
      const plain = searchEffects({ target: "intimidacao", limit: 50 })
      const upper = searchEffects({ target: "INTIMIDAÇÃO", limit: 50 })

      expect(plain.results.map(key)).toEqual(accented.results.map(key))
      expect(upper.results.map(key)).toEqual(accented.results.map(key))
      expect(accented.total).toBe(plain.total)
      expect(accented.results.map((result) => result.name)).toContain("Macabra")
    })

    it("returns nothing for a target that does not exist", () => {
      const response = searchEffects({ target: "xyzzy123" })
      expect(response.results).toEqual([])
      expect(response.total).toBe(0)
    })
  })

  describe("attribute alias symmetry — full name and short form are the same target", () => {
    it('matches the `acc_carisma` +4 through "Carisma", not only through "car"', () => {
      const response = searchEffects({ target: "Carisma", entityTypes: ["magia"], limit: 50 })
      const aparencia = findResult(response, "aparencia_perfeita", "magia")

      expect(aparencia).toBeDefined()
      const accumulation = evidenceAt(aparencia!, "magias.effects[1].amount")
      expect(accumulation).toEqual({
        text: "4",
        classification: "structured",
        source: "magias.effects[1].amount",
        value: 4,
        operation: "bonus",
        // the reported target keeps the spelling the DATA uses (`car`), it is
        // never rewritten to the query's spelling
        target: "car",
      })
      // the `set_carisma` sibling is still gated: assignment, not +20
      expect(aparencia!.effectEvidence.some((item) => item.value === 20)).toBe(false)
      const setItem = evidenceAt(aparencia!, "magias.effects[0].value")
      expect(setItem).toMatchObject({ classification: "unclassified", operation: "neutral", target: "car" })
      expect(setItem?.value).toBeUndefined()
    })

    it('keeps the short alias "car" working (the match is symmetric)', () => {
      const response = searchEffects({ target: "car", entityTypes: ["magia"], limit: 50 })
      const aparencia = findResult(response, "aparencia_perfeita", "magia")

      expect(aparencia).toBeDefined()
      expect(evidenceAt(aparencia!, "magias.effects[1].amount")).toMatchObject({
        classification: "structured",
        value: 4,
        operation: "bonus",
        target: "car",
      })
    })

    it('matches `bonus_atributo.destreza` from both "Destreza" and "des"', () => {
      for (const target of ["Destreza", "des"]) {
        const response = searchEffects({ target, entityTypes: ["acessorio_magico"], limit: 50 })
        const pulseiras = findResult(response, "pulseiras_da_celeridade", "acessorio_magico")

        expect(pulseiras, `target "${target}"`).toBeDefined()
        expect(
          evidenceAt(pulseiras!, "acessorios_magicos.efeito.bonus_atributo.destreza")
        ).toMatchObject({
          classification: "structured",
          value: 2,
          operation: "bonus",
          target: "destreza",
        })
      }
    })

    it('reaches the short form `for` from the accented full name "Força"', () => {
      const response = searchEffects({ target: "Força", entityTypes: ["magia"], limit: 50 })
      const animar = findResult(response, "animar_objetos", "magia")

      expect(animar).toBeDefined()
      const leaves = animar!.effectEvidence.filter((item) => item.target === "for")
      expect(leaves.length).toBeGreaterThan(0)
      // `attribute: "for,des,pv"` resolves to its first known token (`for`)
      expect(leaves[0].source).toBe("magias.effects[0].amount")

      // and the reverse direction: the short alias reaches the full spelling
      const reverse = searchEffects({ target: "for", entityTypes: ["acessorio_magico"], limit: 50 })
      expect(
        evidenceAt(findResult(reverse, "cinto_da_forca_do_gigante", "acessorio_magico")!, "acessorios_magicos.efeito.bonus_atributo.forca")
      ).toMatchObject({ classification: "structured", value: 2, target: "forca" })
    })

    it('matches "int" to `inteligencia` as an alias-group member, never as a substring', () => {
      // group member: `int` IS Inteligência, so the structured leaf must match
      const byAlias = searchEffects({ target: "int", entityTypes: ["acessorio_magico"], limit: 50 })
      expect(
        evidenceAt(findResult(byAlias, "tiara_da_sapiencia", "acessorio_magico")!, "acessorios_magicos.efeito.bonus_atributo.inteligencia")
      ).toMatchObject({ classification: "structured", value: 2, target: "inteligencia" })

      // not a substring: `intel` is a mere prefix of the full name, not an alias
      expect(searchEffects({ target: "intel", entityTypes: ["acessorio_magico"] }).total).toBe(0)

      // and `int` does not leak into skills whose name merely contains it
      expect(findResult(searchEffects({ target: "int", entityTypes: ["melhoria"], limit: 50 }), "macabra")).toBeUndefined()
    })
  })

  describe("bookkeeping keys never become modifiers", () => {
    it("never reports the adaptation price `custo_adaptacao` as a value", () => {
      const bounded = searchEffects({ minValue: 2, entityTypes: ["armadura"], limit: 50 })
      expect(findResult(bounded, "armadura_completa", "armadura")).toBeUndefined()

      // an unbounded scan must not surface the price as proof either
      const broad = searchEffects({ entityTypes: ["armadura"], limit: 50 })
      const completa = findResult(broad, "armadura_completa", "armadura")
      expect(completa?.effectEvidence.some((item) => item.value === 200)).toBeFalsy()
      expect(
        allEvidence(broad).some((item) => (item.source ?? "").includes("custo_adaptacao"))
      ).toBe(false)
    })

    it("never reports a PM cost (`custo_pm`) as a +2 modifier", () => {
      // `botas_aladas` carries `custo_pm: 2` — a cost to cast, not a bonus
      const response = searchEffects({ minValue: 2, entityTypes: ["acessorio_magico"], limit: 50 })
      expect(findResult(response, "botas_aladas", "acessorio_magico")).toBeUndefined()

      const broad = searchEffects({ entityTypes: ["acessorio_magico"], limit: 50 })
      for (const item of allEvidence(broad)) {
        expect(item.source ?? "").not.toMatch(/\.custo_pm$/)
      }
    })

    it("never reports a duration in rounds (`duracao_rodadas`) as a value, but keeps the raw text", () => {
      const response = searchAll({ target: "duracao", entityTypes: ["item"] })
      const rounds: Record<string, number> = {
        cicuta: 3,
        nevoa_toxica: 3,
        peconha_concentrada: 3,
        peconha_potente: 3,
        po_de_lich: 5,
      }

      for (const [id, value] of Object.entries(rounds)) {
        const poison = findResult(response, id, "item")
        expect(poison, id).toBeDefined()
        // the datum stays visible as evidence …
        expect(evidenceAt(poison!, "itens.effects.falha.duracao_rodadas")).toEqual({
          text: `duracao_rodadas: ${value}`,
          classification: "unclassified",
          source: "itens.effects.falha.duracao_rodadas",
          operation: "neutral",
        })
      }

      // … but the number is never a modifier, in any query shape
      expect(
        allEvidence(response).some(
          (item) => (item.source ?? "").endsWith(".duracao_rodadas") && item.value !== undefined
        )
      ).toBe(false)
      const bounded = searchAll({ minValue: 2, entityTypes: ["item"] })
      for (const id of Object.keys(rounds)) {
        expect(findResult(bounded, id, "item"), id).toBeUndefined()
      }
    })

    it("keeps modifiers that merely contain a bookkeeping word", () => {
      // `reducao_custo_pm` starts with `reducao_`, so the prefix rule misses it
      const items = searchAll({ minValue: 1, maxValue: 1, entityTypes: ["item"] })
      expect(evidenceAt(findResult(items, "po_de_cristal", "item")!, "itens.effects.reducao_custo_pm")).toMatchObject({
        text: "reducao_custo_pm: 1",
        classification: "unclassified",
        value: 1,
        operation: "bonus",
      })

      const melhorias = searchEffects({ target: "custo", entityTypes: ["melhoria"], limit: 50 })
      expect(
        evidenceAt(findResult(melhorias, "harmonizada", "melhoria")!, "melhorias.efeito.reducao_custo_pm_habilidade")
      ).toMatchObject({ value: 1, operation: "bonus" })
      expect(
        evidenceAt(findResult(melhorias, "harmonizado", "melhoria")!, "melhorias.efeito.reducao_custo_pm_magia")
      ).toMatchObject({ value: 1, operation: "bonus" })

      const penalidade = searchEffects({ target: "penalidade", entityTypes: ["melhoria"] })
      expect(
        evidenceAt(findResult(penalidade, "ajustada", "melhoria")!, "melhorias.efeito.reducao_penalidade_armadura")
      ).toMatchObject({ value: 1, operation: "bonus" })
    })
  })

  describe("hedges", () => {
    it("marks a hedged description sentence unclassified and clears its value", () => {
      const response = searchEffects({ target: "diplomacia", entityTypes: ["item"] })
      const farrapos = findResult(response, "farrapos_de_ermitao", "item")

      const prose = evidenceAt(farrapos!, "itens.description")
      expect(prose).toMatchObject({ classification: "unclassified" })
      expect(prose?.text).toContain("não")
      expect(prose?.value).toBeUndefined()
    })

    it("treats `sem` and `menos` as hedges too", () => {
      const response = searchEffects({ target: "diplomacia", entityTypes: ["poder"], limit: 50 })
      const hedged = allEvidence(response).filter((item) =>
        item.source?.endsWith(".description")
      )
      expect(hedged.length).toBeGreaterThan(0)
      for (const item of hedged) {
        if (/\b(sem|menos|nao)\b/.test(item.text)) expect(item.classification).toBe("unclassified")
      }
      const rede = findResult(response, "rede_de_contatos", "poder")
      if (rede) {
        const prose = evidenceAt(rede, "poderes.description")
        if (prose && prose.text.includes("sem custo")) expect(prose.classification).toBe("unclassified")
      }
    })

    it("does not treat duration words (enquanto/durante) as hedges", () => {
      const response = searchEffects({ target: "dano", entityTypes: ["poder"], limit: 50 })
      for (const item of allEvidence(response)) {
        if (!item.source?.endsWith(".description")) continue
        if (!/\b(enquanto|durante)\b/.test(item.text)) continue
        expect(item.classification).not.toBe("unclassified")
      }
    })
  })

  describe("type gate — the array item's `type` decides if the number is a modifier", () => {
    it("treats `set_carisma: 20` as an assignment, not as +20 Carisma", () => {
      const response = searchEffects({ target: "car", entityTypes: ["magia"], limit: 50 })
      const aparencia = findResult(response, "aparencia_perfeita", "magia")

      expect(aparencia).toBeDefined()
      // no `+20` claim anywhere in the response
      expect(allEvidence(response).some((item) => item.value === 20)).toBe(false)

      const setItem = evidenceAt(aparencia!, "magias.effects[0].value")
      expect(setItem).toMatchObject({
        text: "20",
        classification: "unclassified",
        operation: "neutral",
      })
      expect(setItem?.value).toBeUndefined()

      // `acc_carisma` is a real accumulation and stays structured
      expect(evidenceAt(aparencia!, "magias.effects[1].amount")).toEqual({
        text: "4",
        classification: "structured",
        source: "magias.effects[1].amount",
        value: 4,
        operation: "bonus",
        target: "car",
      })
    })

    it("treats `cura: 200` as the total healed, not as +200 PV", () => {
      const response = searchEffects({ target: "cura", entityTypes: ["magia"], limit: 50 })
      const segunda = findResult(response, "segunda_chance", "magia")

      expect(segunda).toBeDefined()
      expect(allEvidence(response).some((item) => item.value === 200)).toBe(false)
      expect(segunda!.effectEvidence.every((item) => item.value === undefined)).toBe(true)
      expect(segunda!.effectEvidence.some((item) => item.classification === "structured")).toBe(false)
      // the very element that used to be reported as +200 carries no number
      expect(evidenceAt(segunda!, "magias.effects[0].type")).toMatchObject({
        text: "cura",
        classification: "unclassified",
        operation: "neutral",
      })
    })

    it("treats `outro` with a CD as no modifier at all", () => {
      const response = searchEffects({ target: "acrobacia", entityTypes: ["magia"], limit: 50 })
      const area = findResult(response, "area_escorregadia", "magia")

      expect(area).toBeDefined()
      expect(allEvidence(response).some((item) => item.value === 10)).toBe(false)
      const amount = evidenceAt(area!, "magias.effects[0].amount")
      expect(amount).toMatchObject({ text: "10", classification: "unclassified", operation: "neutral" })
      expect(amount?.value).toBeUndefined()
    })

    it("never puts a value on an `amount_targets` item", () => {
      const response = searchEffects({ target: "sab", entityTypes: ["poder"], limit: 50 })
      const missa = findResult(response, "missa_bencao_da_vida", "poder")

      expect(missa).toBeDefined()
      const targets = evidenceAt(missa!, "poderes.effects[1].amount")
      expect(targets).toMatchObject({ text: "1_mas_bonus_sab", classification: "unclassified" })
      expect(targets?.value).toBeUndefined()
      expect(missa!.effectEvidence.every((item) => item.value === undefined)).toBe(true)
    })

    it("still reports `skill_improvement` value 2 as structured (regression guard)", () => {
      const fortitude = searchEffects({ target: "fortitude", entityTypes: ["poder"], limit: 50 })
      expect(evidenceAt(findResult(fortitude, "vitalidade", "poder")!, "poderes.effects[1].value")).toEqual({
        text: "value: 2",
        classification: "structured",
        source: "poderes.effects[1].value",
        value: 2,
        operation: "bonus",
        target: "fortitude",
      })

      const diplomacia = searchEffects({ target: "diplomacia", entityTypes: ["poder"], limit: 50 })
      expect(evidenceAt(findResult(diplomacia, "pajem", "poder")!, "poderes.effects[0].value")).toMatchObject({
        classification: "structured",
        value: 2,
        target: "diplomacia",
      })
    })

    it("drops non-modifier totals from minValue answers", () => {
      const response = searchAll({ minValue: 2 })

      for (const id of ["segunda_chance", "deflagracao_de_mana", "campo_de_forca"]) {
        expect(findResult(response, id)).toBeUndefined()
      }
      // the same spell is still reachable, now only through the real accumulation
      const aparencia = findResult(response, "aparencia_perfeita", "magia")
      expect(aparencia).toBeDefined()
      expect(aparencia!.effectEvidence.map((item) => item.value)).toEqual([4])
      // percorre todas as páginas da resposta mais larga do banco
    }, 20_000)

    it("treats a recognized compound penalty type as a modifier", () => {
      const response = searchEffects({ target: "todos_os_testes", entityTypes: ["magia"] })
      expect(evidenceAt(findResult(response, "requiem", "magia")!, "magias.effects[0].amount")).toMatchObject({
        classification: "structured",
        value: -5,
        operation: "penalty",
        target: "todos_os_testes",
      })
    })
  })

  describe("result assembly", () => {
    it("orders effectEvidence by classification and then by source", () => {
      const response = searchEffects({ target: "intimidacao", limit: 50 })
      for (const result of response.results) {
        expect(result.effectEvidence.length).toBeLessThanOrEqual(10)
        const ranks = result.effectEvidence.map((item) => RANK[item.classification])
        expect(ranks).toEqual([...ranks].sort((a, b) => a - b))

        for (const rank of [0, 1, 2]) {
          const sources = result.effectEvidence
            .filter((item) => RANK[item.classification] === rank)
            .map((item) => item.source ?? "")
          expect(sources).toEqual([...sources].sort())
        }
      }
    })

    it("populates SearchResult.evidence with at most 5 effectEvidence texts", () => {
      const response = searchEffects({ target: "cura", limit: 50 })
      const withEvidence = response.results.filter((result) => result.evidence !== undefined)
      expect(withEvidence.length).toBeGreaterThan(0)

      for (const result of withEvidence) {
        expect(result.evidence!.length).toBeLessThanOrEqual(5)
        const texts = result.effectEvidence.map((item) => item.text)
        for (const snippet of result.evidence!) expect(texts).toContain(snippet)
      }
    })

    it("never sets score", () => {
      for (const result of searchEffects({ target: "cura", limit: 50 }).results) {
        expect(result.score).toBeUndefined()
      }
    })

    it("marks prose-only matches with the description channel", () => {
      const response = searchAll({ target: "diplomacia", entityTypes: ["poder"] })
      const proseOnly = response.results.find((result) =>
        result.effectEvidence.every((item) => item.source === "poderes.description")
      )
      expect(proseOnly).toBeDefined()
      expect(proseOnly?.matchedBy).toContain("description")
      expect(proseOnly?.effectEvidence.every((item) => item.source === "poderes.description")).toBe(true)
    })

    it("omits every match channel when the only evidence is unclassified", () => {
      const response = searchEffects({ minValue: 2, maxValue: 2, entityTypes: ["melhoria"] })
      const atroz = findResult(response, "atroz", "melhoria")
      expect(atroz).toBeDefined()
      expect(atroz?.effectEvidence.map((item) => item.classification)).toEqual(["unclassified"])
      expect(atroz?.matchedBy).toEqual([])
    })

    it("keeps sources resolved through the shared adapter", () => {
      const response = searchEffects({ target: "intimidacao", limit: 20 })
      const macabra = findResult(response, "macabra", "melhoria")
      expect(macabra?.sources.length).toBeGreaterThan(0)
      expect(macabra?.sources.every((source) => typeof source.bookId === "string")).toBe(true)
    })
  })

  describe("ordering", () => {
    it("orders structured before text_match before unclassified, then by magnitude", () => {
      const response = searchEffects({ minValue: 2, entityTypes: ["melhoria"], limit: 50 })
      const ranks = response.results.map((result) =>
        Math.min(...result.effectEvidence.map((item) => RANK[item.classification]))
      )
      expect(ranks).toEqual([...ranks].sort((a, b) => a - b))

      const magnitudes = response.results.map((result) => {
        const values = result.effectEvidence
          .map((item) => item.value)
          .filter((value): value is number => value !== undefined)
        return values.length === 0 ? -1 : Math.max(...values.map(Math.abs))
      })
      // only proven values are compared, so a penalty of -5 outranks a -2 one
      expect(magnitudes[0]).toBeGreaterThanOrEqual(magnitudes[magnitudes.length - 1])
    })

    it("breaks ties by canonical table order and then raw id", () => {
      const response = searchEffects({ target: "intimidacao", limit: 50 })
      const keys = response.results.map(key)
      expect(keys.indexOf("melhoria:macabra")).toBeLessThan(keys.indexOf("item:bandana"))
      expect(keys.indexOf("item:bandana")).toBeLessThan(keys.indexOf("poder:olhos_vermelhos"))
    })

    it("is deterministic across calls", () => {
      const a = JSON.stringify(searchEffects({ target: "intimidacao", limit: 50 }))
      const b = JSON.stringify(searchEffects({ target: "intimidacao", limit: 50 }))
      expect(a).toBe(b)

      const c = JSON.stringify(searchEffects({ minValue: 2, entityTypes: ["melhoria", "item"] }))
      const d = JSON.stringify(searchEffects({ minValue: 2, entityTypes: ["melhoria", "item"] }))
      expect(c).toBe(d)
    })
  })

  describe("filters", () => {
    it("filters by entityTypes", () => {
      const response = searchEffects({ target: "intimidacao", entityTypes: ["poder"] })
      expect(response.total).toBeGreaterThan(0)
      expect(response.results.every((result) => result.type === "poder")).toBe(true)
      expect(findResult(response, "bandana")).toBeUndefined()

      const items = searchEffects({ target: "intimidacao", entityTypes: ["item"] })
      expect(items.results.every((result) => result.type === "item")).toBe(true)
      expect(findResult(items, "bandana", "item")).toBeDefined()
    })

    it("filters by bookIds without trimming sources", () => {
      const all = searchEffects({ target: "intimidacao", limit: 50 })
      const ameacas = searchEffects({ target: "intimidacao", bookIds: ["ameacas_de_arton"], limit: 50 })

      expect(findResult(all, "bandana", "item")).toBeDefined()
      expect(ameacas.total).toBeLessThan(all.total)
      expect(findResult(ameacas, "macabra", "melhoria")).toBeDefined()
      for (const result of ameacas.results) {
        expect(result.sources.some((source) => source.bookId === "ameacas_de_arton")).toBe(true)
      }
    })

    it("drops value-less items when a bound is given", () => {
      const response = searchEffects({ minValue: 2, entityTypes: ["melhoria"], limit: 50 })
      expect(response.total).toBeGreaterThan(0)
      for (const item of allEvidence(response)) {
        expect(item.value).toBeDefined()
        expect(item.value!).toBeGreaterThanOrEqual(2)
      }
    })

    it("applies maxValue on the proven value", () => {
      const response = searchEffects({ maxValue: -1, target: "diplomacia" })
      expect(response.total).toBeGreaterThan(0)
      for (const item of allEvidence(response)) {
        expect(item.value!).toBeLessThanOrEqual(-1)
      }
    })

    it("reports total before limit", () => {
      const capped = searchEffects({ target: "dano", limit: 3 })
      const full = searchEffects({ target: "dano", limit: 50 })
      expect(capped.results).toHaveLength(3)
      expect(capped.total).toBe(full.total)
    })

    it("returns an empty envelope when filters exclude everything", () => {
      const response = searchEffects({ target: "intimidação", entityTypes: ["condicao"] })
      expect(response).toEqual({ query: "intimidação", results: [], total: 0, keyAttribute: { target: "carisma", name: "Carisma" } })
    })
  })

  describe("nome, type em inglês e paginação", () => {
    it("searches the entity name as a token (the power called Valentão)", () => {
      const response = searchEffects({ target: "valentao" })
      const valentao = findResult(response, "valentao_guerreiro", "poder")

      expect(valentao).toBeDefined()
      expect(valentao?.name).toBe("Valentão")
      expect(evidenceAt(valentao!, "poderes.name")).toEqual({
        text: "Valentão",
        classification: "text_match",
        source: "poderes.name",
      })
      expect(valentao?.matchedBy).toEqual(expect.arrayContaining(["name", "effect"]))
    })

    it("translates the English effect type, so 'ataque' reaches attack_improvement", () => {
      const response = searchEffects({ target: "ataque", entityTypes: ["poder"], limit: 50 })
      const valentao = findResult(response, "valentao_guerreiro", "poder")

      expect(valentao).toBeDefined()
      // the citation keeps the stored spelling — only matching is translated
      expect(evidenceAt(valentao!, "poderes.effects[0].type")).toMatchObject({
        text: "attack_improvement",
        classification: "text_match",
      })
      // …and the sibling magnitude stays attached with its proven value
      expect(evidenceAt(valentao!, "poderes.effects[0].value")).toMatchObject({
        text: "value: 2",
        value: 2,
        operation: "bonus",
      })
    })

    it("reaches defense_improvement through 'defesa'", () => {
      const byTerm = searchEffects({ target: "defesa", entityTypes: ["poder"], limit: 50 })
      expect(byTerm.total).toBeGreaterThan(0)
      expect(
        allEvidence(byTerm).some(
          (item) => (item.source ?? "").endsWith(".type") && /defense/.test(item.text)
        )
      ).toBe(true)
    })

    it("walks past the 50-result cap with offset", () => {
      const first = searchEffects({ target: "ataque", limit: 50 })
      const second = searchEffects({ target: "ataque", limit: 50, offset: 50 })
      const third = searchEffects({ target: "ataque", limit: 50, offset: 100 })

      expect(first.total).toBeGreaterThan(50)
      expect(first.results).toHaveLength(50)
      expect(second.results.length).toBeGreaterThan(0)
      expect(second.total).toBe(first.total)
      expect(third.total).toBe(first.total)

      const firstKeys = new Set(first.results.map(key))
      for (const result of second.results) expect(firstKeys.has(key(result))).toBe(false)

      const seen = new Set([...first.results, ...second.results, ...third.results].map(key))
      expect(seen.size).toBe(first.results.length + second.results.length + third.results.length)
    })

    it("returns an empty page when offset is past the end", () => {
      const response = searchEffects({ target: "ataque", offset: 100_000 })
      expect(response.results).toEqual([])
      expect(response.total).toBe(searchEffects({ target: "ataque" }).total)
    })

    it("keeps the 50-result cap for limit, with or without offset", () => {
      expect(searchEffects({ target: "ataque", limit: 999 }).results).toHaveLength(50)
      expect(searchEffects({ target: "ataque", limit: 999, offset: 1 }).results).toHaveLength(50)
    })

    it("rejects a negative or non-integer offset", () => {
      expect(() => searchEffects({ target: "ataque", offset: -1 })).toThrow(RangeError)
      expect(() => searchEffects({ target: "ataque", offset: 1.5 })).toThrow(RangeError)
      expect(() => searchEffects({ target: "ataque", offset: Number.NaN })).toThrow(RangeError)
      expect(() => searchEffects({ target: "ataque", offset: "1" as unknown as number })).toThrow(
        /offset/
      )
    })

    it("does not match a stopword-only target", () => {
      expect(searchEffects({ target: "o que é" })).toEqual({
        query: "o que é",
        results: [],
        total: 0,
      })
    })
  })

  describe("classId — filtro pela classe que concede o poder", () => {
    it("isola o poder da classe nomeada (golden nl-10)", () => {
      const response = searchEffects({
        target: "ataque",
        entityTypes: ["poder"],
        classId: "guerreiro",
      })
      const valentao = findResult(response, "valentao_guerreiro", "poder")

      expect(valentao).toBeDefined()
      expect(valentao?.fields?.class_id).toBe("guerreiro")
      expect(valentao?.matchedBy).toEqual(expect.arrayContaining(["effect"]))
    })

    it("separa os homônimos de classes diferentes", () => {
      const guerreiro = searchEffects({
        target: "ataque",
        entityTypes: ["poder"],
        classId: "guerreiro",
      })
      const lutador = searchEffects({
        target: "ataque",
        entityTypes: ["poder"],
        classId: "lutador",
      })

      expect(findResult(guerreiro, "valentao_guerreiro", "poder")).toBeDefined()
      expect(findResult(guerreiro, "valentao_lutador", "poder")).toBeUndefined()
      expect(findResult(lutador, "valentao_lutador", "poder")).toBeDefined()
      expect(findResult(lutador, "valentao_guerreiro", "poder")).toBeUndefined()
    })

    it("sem classId o conjunto é o de sempre (o filtro é aditivo)", () => {
      const plain = searchEffects({ target: "ataque", entityTypes: ["poder"], limit: 50 })
      const filtered = searchEffects({
        target: "ataque",
        entityTypes: ["poder"],
        classId: "guerreiro",
        limit: 50,
      })

      // O alvo "ataque" é largo de propósito: o filtro existe para não depender
      // de paginar 50+ candidatos.
      expect(plain.total).toBeGreaterThan(50)
      expect(filtered.total).toBeLessThan(plain.total)
      expect(filtered.total).toBeGreaterThan(0)
      for (const result of filtered.results) {
        expect(result.fields?.class_id).toBe("guerreiro")
      }
      expect(searchEffects({ target: "ataque", entityTypes: ["poder"], limit: 50 })).toEqual(plain)
    })

    it("não altera nada quando é omitido (mesma saída de `undefined`)", () => {
      const withoutKey = searchEffects({ target: "intimidacao", entityTypes: ["item"] })
      const explicitUndefined = searchEffects({
        target: "intimidacao",
        entityTypes: ["item"],
        classId: undefined,
      })
      expect(explicitUndefined).toEqual(withoutKey)
    })

    it("só `poderes` tem a coluna: com classId os demais tipos saem", () => {
      const response = searchEffects({ target: "ataque", classId: "guerreiro", limit: 50 })
      expect(response.total).toBeGreaterThan(0)
      expect(response.results.every((result) => result.type === "poder")).toBe(true)
      for (const result of response.results) {
        expect(result.fields?.class_id).toBe("guerreiro")
      }
    })

    it("classe inexistente devolve envelope vazio, não erro", () => {
      expect(searchEffects({ target: "ataque", classId: "classe_que_nao_existe" })).toEqual({
        query: "ataque",
        results: [],
        total: 0,
      })
    })

    it("rejeita classId vazio, só espaços ou não-string", () => {
      expect(() => searchEffects({ classId: "" })).toThrow(RangeError)
      expect(() => searchEffects({ classId: "   " })).toThrow(RangeError)
      expect(() => searchEffects({ classId: "  " })).toThrow(/classId/)
      expect(() => searchEffects({ classId: 42 as unknown as string })).toThrow(RangeError)
    })

    it("normaliza as bordas do classId (trim) antes de comparar", () => {
      const trimmed = searchEffects({ target: "ataque", classId: "  guerreiro  " })
      const plain = searchEffects({ target: "ataque", classId: "guerreiro" })
      expect(trimmed.total).toBe(plain.total)
      expect(trimmed.total).toBeGreaterThan(0)
    })
  })

  describe("originId — filtro pela origem que concede o poder", () => {
    it("isola o poder da origem nomeada", () => {
      const response = searchEffects({
        target: "Intimidação",
        entityTypes: ["poder"],
        originId: "capanga",
      })
      const confissao = findResult(response, "confissao", "poder")

      expect(confissao).toBeDefined()
      expect(confissao?.fields?.origin_id).toBe("capanga")
      expect(response.results.every((result) => result.fields?.origin_id === "capanga")).toBe(true)
    })

    it("sem originId o conjunto é o de sempre (o filtro é aditivo)", () => {
      const plain = searchEffects({ target: "Intimidação", entityTypes: ["poder"], limit: 50 })
      const filtered = searchEffects({
        target: "Intimidação",
        entityTypes: ["poder"],
        originId: "capanga",
        limit: 50,
      })

      expect(plain.total).toBeGreaterThan(filtered.total)
      expect(filtered.total).toBeGreaterThan(0)
      expect(searchEffects({ target: "Intimidação", entityTypes: ["poder"], limit: 50 })).toEqual(
        plain
      )
    })

    it("não altera nada quando é omitido (mesma saída de `undefined`)", () => {
      const withoutKey = searchEffects({ target: "intimidacao", entityTypes: ["item"] })
      const explicitUndefined = searchEffects({
        target: "intimidacao",
        entityTypes: ["item"],
        originId: undefined,
      })
      expect(explicitUndefined).toEqual(withoutKey)
    })

    it("só `poderes` tem a coluna: com originId os demais tipos saem", () => {
      const response = searchEffects({ target: "Intimidação", originId: "capanga", limit: 50 })
      expect(response.total).toBeGreaterThan(0)
      expect(response.results.every((result) => result.type === "poder")).toBe(true)
      for (const result of response.results) {
        expect(result.fields?.origin_id).toBe("capanga")
      }
    })

    it("origem inexistente devolve envelope vazio, não erro", () => {
      expect(
        searchEffects({ target: "Intimidação", originId: "origem_que_nao_existe" })
      ).toEqual({
        query: "Intimidação",
        results: [],
        total: 0,
        keyAttribute: { target: "carisma", name: "Carisma" },
      })
    })

    it("rejeita originId vazio, só espaços ou não-string", () => {
      expect(() => searchEffects({ originId: "" })).toThrow(RangeError)
      expect(() => searchEffects({ originId: "   " })).toThrow(RangeError)
      expect(() => searchEffects({ originId: "  " })).toThrow(/originId/)
      expect(() => searchEffects({ originId: 42 as unknown as string })).toThrow(RangeError)
    })

    it("normaliza as bordas do originId (trim) antes de comparar", () => {
      const trimmed = searchEffects({ target: "Intimidação", originId: "  capanga  " })
      const plain = searchEffects({ target: "Intimidação", originId: "capanga" })
      expect(trimmed.total).toBe(plain.total)
      expect(trimmed.total).toBeGreaterThan(0)
    })

    it("classId e originId combinam como AND", () => {
      // `confissao` é da origem `capanga` e não tem class_id: combinar com a
      // classe `guerreiro` precisa zerar o resultado, não reinterpretar o filtro.
      const origin = searchEffects({ target: "Intimidação", entityTypes: ["poder"], originId: "capanga" })
      expect(origin.total).toBeGreaterThan(0)
      expect(
        searchEffects({
          target: "Intimidação",
          entityTypes: ["poder"],
          classId: "guerreiro",
          originId: "capanga",
        }).total
      ).toBe(0)
    })
  })

  describe("safety", () => {
    it("does not interpolate the target into SQL", () => {
      const before = Item.all().length
      let response: EffectSearchResponse | undefined
      expect(() => {
        response = searchEffects({ target: "'; DROP TABLE itens; --" })
      }).not.toThrow()

      // Token matching treats the payload as ordinary tokens; the security
      // property is that nothing was executed and the table is intact.
      expect(response?.query).toBe("'; DROP TABLE itens; --")
      expect(Item.all().length).toBe(before)
    })

    it("survives a punctuation-only target without throwing", () => {
      const response = searchEffects({ target: "!!!" })
      expect(response.results).toEqual([])
      expect(response.total).toBe(0)
      expect(response.query).toBe("!!!")
    })

    it("keeps the payload table intact for every modifiable scope", () => {
      const before = Melhoria.count()
      searchEffects({ target: "'; DROP TABLE melhorias; --" })
      expect(Melhoria.count()).toBe(before)
    })
  })
})
