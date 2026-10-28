import { describe, it, expect } from "vitest"
import {
  PODER_MAPPINGS,
  mapArmadura,
  mapEscudo,
  mapItem,
  mapMagia,
  mapMelhoria,
  mapPoder,
  mapRaca,
} from "../../src/ts/seeder.js"

/**
 * Contratos de mapeamento JSON → linha que fazem `src/ts/seeder.ts` (npm) e
 * `bin/build_db` (gem) escreverem o mesmo banco. Cada caso aqui corresponde a
 * uma divergência real encontrada entre os dois artefatos; a verificação
 * completa (todas as tabelas, todas as linhas) é feita por
 * `scripts/check-seeder-parity.ts`, que é caro demais para o suite unitário.
 */
describe("paridade entre seeders — mapeamentos", () => {
  describe("mapRaca", () => {
    it("mantém devotos NULL quando o JSON não traz a chave", () => {
      const row = mapRaca({ id: "hynne", name: "Hynne", size: "pequeno", movement: 9 })
      expect(row.devotos).toBeNull()
    })

    it("preserva a lista de devotos quando existe", () => {
      const row = mapRaca({ id: "elfo", name: "Elfo", size: "médio", movement: 9, devotos: ["allihanna"] })
      expect(row.devotos).toEqual(["allihanna"])
    })
  })

  describe("mapItem", () => {
    it("lê a categoria da chave portuguesa `categoria`", () => {
      const row = mapItem({ id: "algravia", name: "Algravia", categoria: "alimentacao" })
      expect(row.category).toBe("alimentacao")
    })

    it("aceita `category` como fallback", () => {
      const row = mapItem({ id: "item", name: "Item", category: "alquimico" })
      expect(row.category).toBe("alquimico")
    })

    it("preço/peso ausentes são NULL, não 0", () => {
      const row = mapItem({ id: "mensageiro", name: "Mensageiro", categoria: "servico" })
      expect(row.price).toBeNull()
      expect(row.weight).toBeNull()
    })

    it("preço 0 do JSON é preservado como 0", () => {
      const row = mapItem({ id: "item", name: "Item", preco: 0 })
      expect(row.price).toBe(0)
    })
  })

  describe("mapMelhoria", () => {
    it("embrulha `categoria` em applicable_to quando a lista não existe", () => {
      const row = mapMelhoria({ id: "ajustada", name: "Ajustada", categoria: "arma" })
      expect(row.applicable_to).toEqual(["arma"])
    })

    it("reproduz o aninhamento do Ruby quando `categoria` já é uma lista", () => {
      const row = mapMelhoria({ id: "ajustada", name: "Ajustada", categoria: ["armadura", "escudo"] })
      expect(row.applicable_to).toEqual([["armadura", "escudo"]])
    })

    it("prefere applicable_to explícito", () => {
      const row = mapMelhoria({ id: "x", name: "X", applicable_to: ["arma"], categoria: "armadura" })
      expect(row.applicable_to).toEqual(["arma"])
    })

    it("price ausente é NULL (0 significaria de graça)", () => {
      const row = mapMelhoria({ id: "x", name: "X", categoria: "arma" })
      expect(row.price).toBeNull()
    })
  })

  describe("mapArmadura", () => {
    it("lê penalidade_armadura e projeta especial em properties", () => {
      const row = mapArmadura({
        id: "armadura_de_ossos",
        name: "Armadura de Ossos",
        categoria: "leve",
        preco: 100,
        bonus_defesa: 2,
        penalidade_armadura: -2,
        espacos: 3,
        especial: { bonus_fortitude: 2 },
      })
      expect(row.armor_penalty).toBe(-2)
      expect(row.properties).toEqual([{ bonus_fortitude: 2 }])
    })

    it("sem especial, properties é []", () => {
      const row = mapArmadura({ id: "couro", name: "Couro", categoria: "leve", bonus_defesa: 2 })
      expect(row.properties).toEqual([])
    })
  })

  describe("mapEscudo", () => {
    it("lê penalidade_armadura e mantém properties NULL (o Ruby não projeta especial)", () => {
      const row = mapEscudo({
        id: "escudo_de_couro",
        name: "Escudo de Couro",
        preco: 3,
        bonus_defesa: 1,
        penalidade_armadura: -1,
        espacos: 1,
        especial: { bonus_defesa_ataques_distancia: 2 },
      })
      expect(row.armor_penalty).toBe(-1)
      expect(row.properties).toBeNull()
    })
  })

  describe("mapMagia", () => {
    it("target_up_to é NULL quando o JSON não traz `up_to`", () => {
      const row = mapMagia({ id: "acalmar_animal", name: "Acalmar Animal", target: { amount: 1, up_to: null, type: "criatura" } })
      expect(row.target_up_to).toBeNull()
    })

    it("target_up_to é 0/1 quando a chave existe", () => {
      expect(mapMagia({ id: "x", name: "X", target: { up_to: false } }).target_up_to).toBe(0)
      expect(mapMagia({ id: "x", name: "X", target: { up_to: true } }).target_up_to).toBe(1)
    })

    it("achata effect_details nas colunas effect_*", () => {
      const row = mapMagia({
        id: "alarme",
        name: "Alarme",
        effect_details: { shape: "esfera", dimension: "raio...", size: "9m_yq", other_details: null },
      })
      expect(row.effect_shape).toBe("esfera")
      expect(row.effect_dimension).toBe("raio...")
      expect(row.effect_size).toBe("9m_yq")
      expect(row.effect_other_details).toBeNull()
    })

    it("achata extra_costs nas colunas extra_costs_*", () => {
      const row = mapMagia({
        id: "banimento",
        name: "Banimento",
        extra_costs: { material_component: "itens que se opnham ao alvo", material_component_cost: "T$ 5", pm_sacrifice: 1 },
      })
      expect(row.extra_costs_material_component).toBe("itens que se opnham ao alvo")
      expect(row.extra_costs_material_cost).toBe("T$ 5")
      expect(row.extra_costs_pm_debuff).toBeNull()
      expect(row.extra_costs_pm_sacrifice).toBe(1)
    })
  })

  describe("mapPoder", () => {
    const map = (json: Record<string, unknown>, group: keyof typeof PODER_MAPPINGS) =>
      mapPoder(json, "poder_classe", null, "clerigo", PODER_MAPPINGS[group])

    it("costs é sempre [] — o Ruby nunca escreve a coluna", () => {
      const row = map({ id: "escriba", name: "Escriba", costs: [{ value: 250, type: "tibares" }] }, "habilidades_de_classe")
      expect(row.costs).toEqual([])
    })

    it("habilidades_de_classe: effects ausente vira {} (default do Ruby)", () => {
      expect(map({ id: "x", name: "X", effects: null }, "habilidades_de_classe").effects).toEqual({})
    })

    it("poderes_gerais: effects ausente vira [] (default do Ruby)", () => {
      const row = mapPoder({ id: "x", name: "X" }, "poder_combate", null, null, PODER_MAPPINGS.poderes_gerais)
      expect(row.effects).toEqual([])
    })

    it("poderes_concedidos: effects ausente vira NULL (coluna explícita no INSERT)", () => {
      const row = mapPoder({ id: "x", name: "X" }, "poder_concedido", null, null, PODER_MAPPINGS.poderes_concedidos)
      expect(row.effects).toBeNull()
    })

    it("prerequisites ausente é [] nos grupos com .to_json e NULL nos importados por coluna", () => {
      expect(map({ id: "x", name: "X" }, "habilidades_de_classe").prerequisites).toEqual([])
      const unica = mapPoder({ id: "x", name: "X" }, "habilidade_unica_origem", "origem", null, PODER_MAPPINGS.habilidades_unicas_de_origem)
      expect(unica.prerequisites).toBeNull()
      const tormenta = mapPoder({ id: "x", name: "X" }, "poder_tormenta", null, null, PODER_MAPPINGS.poderes_da_tormenta)
      expect(tormenta.prerequisites).toBeNull()
    })

    it("lê requirements antes de prerequisites nos grupos que fazem fallback", () => {
      const row = map({ id: "x", name: "X", requirements: [{ type: "attr", attr: "forca" }], prerequisites: [] }, "habilidades_de_classe")
      expect(row.prerequisites).toEqual([{ type: "attr", attr: "forca" }])
    })

    it("não lê requirements em habilidades_de_raca (só prerequisites, como o Ruby)", () => {
      const row = map({ id: "x", name: "X", requirements: "ignorado" }, "habilidades_de_raca")
      expect(row.prerequisites).toEqual([])
    })

    it("string em prerequisites vira string JSON (o Ruby chama .to_json)", () => {
      const row = map({ id: "devoto", name: "Devoto", requirements: "ver_texto" }, "habilidades_de_classe")
      expect(row.prerequisites).toBe("\"ver_texto\"")
      expect(JSON.parse(row.prerequisites as string)).toBe("ver_texto")
    })

    it("string em effects vira string JSON nos grupos com .to_json", () => {
      const row = map({ id: "x", name: "X", effects: "ver_texto" }, "habilidades_de_classe")
      expect(row.effects).toBe("\"ver_texto\"")
    })

    it("string em effects fica crua nos grupos importados por coluna", () => {
      const row = mapPoder({ id: "x", name: "X", effects: "ver_texto" }, "poder_concedido", null, null, PODER_MAPPINGS.poderes_concedidos)
      expect(row.effects).toBe("ver_texto")
    })

    it("usa o id quando o nome está ausente", () => {
      expect(map({ id: "x" }, "habilidades_de_classe").name).toBe("x")
    })
  })
})
