import { describe, it, expect } from "vitest"
import {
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

    it("não aninha `categoria` quando ela já é uma lista", () => {
      const row = mapMelhoria({ id: "ajustada", name: "Ajustada", categoria: ["armadura", "escudo"] })
      expect(row.applicable_to).toEqual(["armadura", "escudo"])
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
    it("lê penalidade_armadura e projeta especial em properties", () => {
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
      expect(row.properties).toEqual([{ bonus_defesa_ataques_distancia: 2 }])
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
    // `effects`/`costs`/`prerequisites` já saem codificados em JSON: uma string
    // solta como "ver_texto" precisa virar uma string JSON válida.
    const decode = (row: Record<string, unknown>, column: string) => JSON.parse(row[column] as string)

    it("costs é gravado como veio, e [] quando ausente", () => {
      const costs = [{ value: 250, type: "tibares" }]
      expect(decode(mapPoder({ id: "escriba", name: "Escriba", costs }, "poder_classe"), "costs")).toEqual(costs)
      expect(decode(mapPoder({ id: "x", name: "X" }, "poder_classe"), "costs")).toEqual([])
    })

    it("effects ausente é {} em poder de classe/raça e [] nos demais", () => {
      expect(decode(mapPoder({ id: "x", name: "X", effects: null }, "poder_classe"), "effects")).toEqual({})
      expect(decode(mapPoder({ id: "x", name: "X" }, "habilidade_de_raca"), "effects")).toEqual({})
      expect(decode(mapPoder({ id: "x", name: "X" }, "poder_combate"), "effects")).toEqual([])
      expect(decode(mapPoder({ id: "x", name: "X" }, "poder_concedido"), "effects")).toEqual([])
    })

    it("lê requirements antes de prerequisites, e [] quando nenhum existe", () => {
      const requirements = [{ type: "attr", attr: "forca" }]
      const row = mapPoder({ id: "x", name: "X", requirements, prerequisites: [] }, "poder_classe")
      expect(decode(row, "prerequisites")).toEqual(requirements)
      expect(decode(mapPoder({ id: "x", name: "X" }, "poder_classe"), "prerequisites")).toEqual([])
    })

    it("strings soltas viram strings JSON", () => {
      const row = mapPoder(
        { id: "devoto", name: "Devoto", requirements: "ver_texto", effects: "ver_texto" },
        "poder_classe"
      )
      expect(row.prerequisites).toBe("\"ver_texto\"")
      expect(row.effects).toBe("\"ver_texto\"")
    })

    it("registra o dono (classe, origem ou distinção)", () => {
      expect(mapPoder({ id: "x" }, "poder_classe", { classId: "clerigo" }).class_id).toBe("clerigo")
      expect(mapPoder({ id: "x" }, "habilidade_unica_origem", { originId: "acolito" }).origin_id).toBe("acolito")
      expect(mapPoder({ id: "x" }, "poder_distincao", { distincaoId: "amazona" }).distincao_id).toBe("amazona")
    })

    it("chaves sem coluna própria vão para data", () => {
      const row = mapPoder({ id: "x", name: "X", exclusive_with: ["y"], page: 10 }, "poder_classe")
      expect(row.data).toEqual({ exclusive_with: ["y"] })
    })

    it("usa o id quando o nome está ausente", () => {
      expect(mapPoder({ id: "x" }, "poder_classe").name).toBe("x")
    })
  })
})
