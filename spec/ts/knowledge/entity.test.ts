import { describe, it, expect } from "vitest"
import {
  entityTypeFor,
  toSearchResult,
  compactFields,
  TABLE_TO_ENTITY_TYPE,
  FIELDS_APPLICABLE_TO_MAX,
  FIELDS_DIVINDADE_OBLIGATIONS_COMPACT_MAX,
  FIELDS_GRANTED_POWERS_MAX,
  FIELDS_MAGIA_ENHANCEMENTS_COMPACT_MAX,
  FIELDS_MAGIA_ENHANCEMENTS_MAX,
  FIELDS_ORIGEM_ITEMS_MAX,
  FIELDS_PERICIA_USES_COMPACT_MAX,
  FIELDS_PERICIA_USES_MAX,
  FIELDS_POWER_LIST_MAX,
  FIELDS_PROGRESSION_COMPACT_MAX,
  FIELDS_PROGRESSION_MAX,
  FIELDS_PROPERTIES_MAX,
  FIELDS_RULE_DEPTH_MAX,
  FIELDS_RULE_ITEMS_MAX,
  FIELDS_RULE_KEYS_MAX,
  FIELDS_RULE_STRING_MAX,
  FIELDS_SKILLS_CHOOSE_FROM_MAX,
  FIELDS_SKILLS_MANDATORY_MAX,
  type KnowledgeModelLike,
} from "../../../src/ts/knowledge/entity.js"
import { AcessorioMagico } from "../../../src/ts/models/acessorio_magico.js"
import { Arma } from "../../../src/ts/models/arma.js"
import { Armadura } from "../../../src/ts/models/armadura.js"
import { Classe } from "../../../src/ts/models/classe.js"
import { Condicao } from "../../../src/ts/models/condicao.js"
import { Divindade } from "../../../src/ts/models/divindade.js"
import { Encantamento } from "../../../src/ts/models/encantamento.js"
import { Escudo } from "../../../src/ts/models/escudo.js"
import { Item } from "../../../src/ts/models/item.js"
import { Magia } from "../../../src/ts/models/magia.js"
import { MaterialEspecial } from "../../../src/ts/models/material_especial.js"
import { Melhoria } from "../../../src/ts/models/melhoria.js"
import { Origem } from "../../../src/ts/models/origem.js"
import { Pericia } from "../../../src/ts/models/pericia.js"
import { Pocao } from "../../../src/ts/models/pocao.js"
import { Poder } from "../../../src/ts/models/poder.js"
import { Raca } from "../../../src/ts/models/raca.js"
import { Regra } from "../../../src/ts/models/regra.js"
import { Tabela } from "../../../src/ts/models/tabela.js"
import type { BookReference } from "../../../src/ts/models/concerns/book_referenceable.js"

describe("knowledge/entity", () => {
  describe("entityTypeFor", () => {
    it("maps every entity table in TABLE_TO_ENTITY_TYPE", () => {
      const entries = Object.entries(TABLE_TO_ENTITY_TYPE)
      expect(entries).toHaveLength(33)
      for (const [table, type] of entries) {
        expect(entityTypeFor(table)).toBe(type)
      }
    })

    it("maps the canonical entity tables explicitly", () => {
      expect(entityTypeFor("armas")).toBe("arma")
      expect(entityTypeFor("armaduras")).toBe("armadura")
      expect(entityTypeFor("escudos")).toBe("escudo")
      expect(entityTypeFor("itens")).toBe("item")
      expect(entityTypeFor("melhorias")).toBe("melhoria")
      expect(entityTypeFor("encantamentos")).toBe("encantamento")
      expect(entityTypeFor("materiais_especiais")).toBe("material_especial")
      expect(entityTypeFor("pocoes")).toBe("pocao")
      expect(entityTypeFor("acessorios_magicos")).toBe("acessorio_magico")
      expect(entityTypeFor("magias")).toBe("magia")
      expect(entityTypeFor("poderes")).toBe("poder")
      expect(entityTypeFor("classes")).toBe("classe")
      expect(entityTypeFor("origens")).toBe("origem")
      expect(entityTypeFor("racas")).toBe("raca")
      expect(entityTypeFor("divindades")).toBe("divindade")
      expect(entityTypeFor("condicoes")).toBe("condicao")
      expect(entityTypeFor("regras")).toBe("regra")
      expect(entityTypeFor("pericias")).toBe("pericia")
      expect(entityTypeFor("tabelas")).toBe("tabela")
    })

    it("refuses metadata and unknown tables", () => {
      expect(entityTypeFor("indice_remissivo")).toBeNull()
      expect(entityTypeFor("livros")).toBeNull()
      expect(entityTypeFor("unknown_table")).toBeNull()
    })
  })

  describe("toSearchResult — real entities", () => {
    it("maps an Arma with non-empty sources", () => {
      const adaga = Arma.find("adaga")!
      const result = toSearchResult(adaga, "armas")

      expect(result.id).toBe("adaga")
      expect(result.type).toBe("arma")
      expect(result.name).toBe("Adaga")
      expect(result.matchedBy).toEqual([])
      expect(result.score).toBeUndefined()
      expect(result.evidence).toBeUndefined()

      expect(result.sources.length).toBeGreaterThan(0)
      const ref = result.sources[0]
      expect(ref.bookId).toBe("t20_eja")
      expect(ref.bookName).toBe("Tormenta 20 - Edição Jogo do Ano")
      expect(ref.bookAbbreviation).toBe("T20 - EJA")
      expect(ref.page).toBe(152)
      expect(ref.formatted).toMatch(/^T20.*p\. \d+$/)
      // `SourceReference` exposes English keys only; the legacy Portuguese
      // keys must never leak into the public shape.
      const rawRef = ref as unknown as Record<string, unknown>
      expect(rawRef.livro).toBeUndefined()
      expect(rawRef.pagina).toBeUndefined()
    })

    it("maps a Divindade (Allihanna, p. 103)", () => {
      const allihanna = Divindade.find("allihanna")!
      const result = toSearchResult(allihanna, "divindades")

      expect(result.type).toBe("divindade")
      expect(result.sources.map((s) => s.page)).toContain(103)
    })

    it("preserves multiple sources for a multi-source Melhoria (Espinhosa)", () => {
      const espinhosa = Melhoria.find("espinhosa")!
      const result = toSearchResult(espinhosa, "melhorias")

      expect(result.type).toBe("melhoria")
      expect(result.sources).toHaveLength(2)
      expect(result.sources.map((s) => s.page)).toEqual([401, 171])
      expect(result.sources.map((s) => s.bookId)).toEqual([
        "ameacas_de_arton",
        "t20_eja",
      ])
    })

    it("maps a Magia with a single indexed source (Bola de Fogo, p. 188)", () => {
      const bolaDeFogo = Magia.find("bola_de_fogo")!
      const result = toSearchResult(bolaDeFogo, "magias")

      expect(result.type).toBe("magia")
      expect(result.sources).toHaveLength(1)
      expect(result.sources[0].page).toBe(188)
    })

    it("scopes Pocao sources by tabela (Bola de Fogo, p. 347)", () => {
      const pocao = Pocao.find("bola_de_fogo")!
      const result = toSearchResult(pocao, "pocoes")

      expect(result.type).toBe("pocao")
      expect(result.sources).toHaveLength(1)
      expect(result.sources[0].page).toBe(347)
    })

    it("maps an AcessorioMagico", () => {
      const acessorio = AcessorioMagico.find("amuleto_da_robustez")!
      const result = toSearchResult(acessorio, "acessorios_magicos")

      expect(result.type).toBe("acessorio_magico")
      expect(result.id).toBe("amuleto_da_robustez")
    })
  })

  describe("toSearchResult — description handling", () => {
    const emptySources: BookReference[] = []

    it("includes a non-empty description", () => {
      const model: KnowledgeModelLike = {
        id: "x",
        name: "X",
        description: "Uma descrição.",
        bookReferences: () => emptySources,
      }
      const result = toSearchResult(model, "armas")
      expect(result.description).toBe("Uma descrição.")
    })

    it("omits the description key when description is null", () => {
      const model: KnowledgeModelLike = {
        id: "x",
        name: "X",
        description: null,
        bookReferences: () => emptySources,
      }
      const result = toSearchResult(model, "armas")
      expect(result.description).toBeUndefined()
      expect("description" in result).toBe(false)
    })

    it("omits the description key when description is empty", () => {
      const model: KnowledgeModelLike = {
        id: "x",
        name: "X",
        description: "",
        bookReferences: () => emptySources,
      }
      const result = toSearchResult(model, "armas")
      expect(result.description).toBeUndefined()
      expect("description" in result).toBe(false)
    })

    it("omits the description key when the model exposes no description", () => {
      const model: KnowledgeModelLike = {
        id: "x",
        name: "X",
        bookReferences: () => emptySources,
      }
      const result = toSearchResult(model, "armas")
      expect(result.description).toBeUndefined()
    })

    it("yields an empty sources array when the model has no references", () => {
      const model: KnowledgeModelLike = {
        id: "x",
        name: "X",
        bookReferences: () => [],
      }
      const result = toSearchResult(model, "armas")
      expect(result.sources).toEqual([])
    })
  })

  describe("toSearchResult — refusals", () => {
    it("throws TypeError for a metadata table", () => {
      const model: KnowledgeModelLike = {
        id: "x",
        name: "X",
        bookReferences: () => [],
      }
      expect(() => toSearchResult(model, "indice_remissivo")).toThrow(TypeError)
      expect(() => toSearchResult(model, "livros")).toThrow(TypeError)
    })

    it("throws TypeError for an unknown table", () => {
      const model: KnowledgeModelLike = {
        id: "x",
        name: "X",
        bookReferences: () => [],
      }
      expect(() => toSearchResult(model, "unknown_table")).toThrow(TypeError)
    })
  })

  // ── Curated structured fields ──────────────────────────────────────────────
  //
  // Motivation: `docs/knowledge-query.md` §18.4 — 6 of 15 natural-language
  // questions were unanswerable because the payload dropped structured columns
  // the database already had. These specs pin the block to the real DB.

  /** The keys each curated type may expose — nothing else is allowed. */
  const CURATED_KEYS: Record<string, string[]> = {
    arma: ["category", "damage", "damage_type", "critical", "range", "weight", "price", "properties"],
    armadura: ["category", "defense_bonus", "armor_penalty", "weight", "price", "properties"],
    escudo: ["defense_bonus", "armor_penalty", "weight", "price", "properties"],
    item: ["category", "price", "weight", "effects"],
    pocao: ["pm_cost", "categoria", "preco", "roll_min", "roll_max", "aprimoramento"],
    acessorio_magico: ["categoria", "preco", "roll_min", "roll_max", "efeito"],
    encantamento: ["categoria", "escudo_only", "conta_como_dois", "prerequisitos", "efeito"],
    melhoria: ["applicable_to", "price", "efeito"],
    material_especial: ["applicable_to", "price_modifier"],
    pericia: ["atributo", "trained_only", "armor_penalty", "resistance_skill", "uses"],
    condicao: ["condition_type", "effects", "escalates_to"],
    magia: ["circle", "school", "execution", "range", "duration", "target", "enhancements", "effects"],
    divindade: [
      "title",
      "energy",
      "granted_powers",
      "devotees",
      "preferred_weapon",
      "obligations_restrictions",
      "holy_symbol",
    ],
    origem: ["benefits", "items", "unique_power"],
    classe: ["hit_points", "mana_points", "skills", "progression"],
    raca: ["size", "movement", "vision", "vision_range", "attribute_bonuses", "skill_bonuses"],
    poder: ["class_id", "origin_id", "distincao_id", "effects", "prerequisites", "costs"],
    regra: ["data"],
  }

  /** Collects every string, array length, object width and container depth. */
  function audit(value: unknown, depth = 0): {
    maxDepth: number
    maxKeys: number
    maxItems: number
    maxString: number
  } {
    if (typeof value === "string") {
      return { maxDepth: depth, maxKeys: 0, maxItems: 0, maxString: value.length }
    }
    if (value === null || typeof value !== "object") {
      return { maxDepth: depth, maxKeys: 0, maxItems: 0, maxString: 0 }
    }
    const children = Array.isArray(value)
      ? value
      : Object.values(value as Record<string, unknown>)
    const stats = { maxDepth: depth, maxKeys: Array.isArray(value) ? 0 : children.length, maxItems: Array.isArray(value) ? children.length : 0, maxString: 0 }
    for (const child of children) {
      const nested = audit(child, child !== null && typeof child === "object" ? depth + 1 : depth)
      stats.maxDepth = Math.max(stats.maxDepth, nested.maxDepth)
      stats.maxKeys = Math.max(stats.maxKeys, nested.maxKeys)
      stats.maxItems = Math.max(stats.maxItems, nested.maxItems)
      stats.maxString = Math.max(stats.maxString, nested.maxString)
    }
    return stats
  }

  describe("toSearchResult — curated fields", () => {
    it("classe: HP/MP, perícias e progressão vêm do banco", () => {
      const barbaro = Classe.find("barbaro")!
      const fields = toSearchResult(barbaro, "classes").fields!

      // "quanto de vida o bárbaro tem no nível 1?" — the measured gap.
      expect(fields.hit_points).toEqual({ initial: 24, per_level: 6 })
      expect(fields.hit_points).toEqual(barbaro.hitPoints)
      expect(fields.mana_points).toEqual({ per_level: 3 })

      // "quais perícias a classe é obrigada a treinar?"
      expect(fields.skills).toMatchObject({
        choose_amount: 4,
        mandatory: [
          { name: "Fortitude", attribute: "Con" },
          { name: "Luta", attribute: "For" },
        ],
      })

      // "o que o bárbaro ganha por nível?" — every level, exactly as stored.
      const progression = fields.progression as Array<Record<string, unknown>>
      expect(progression).toHaveLength(barbaro.progression.length)
      expect(progression[0]).toEqual({ level: 1, abilities: ["furia"] })
      expect(progression.at(-1)).toMatchObject({ level: 20 })

      // Everything fit inside the caps: no silent cut.
      expect(fields.truncated).toBeUndefined()
    })

    it("raca: visão, tamanho, deslocamento e bônus de atributo", () => {
      const anao = Raca.find("anao")!
      const fields = toSearchResult(anao, "racas").fields!

      // "qual raça tem visão no escuro e mais destreza?"
      expect(fields.vision).toBe("visao_no_escuro")
      expect(fields.size).toBe("médio")
      expect(fields.movement).toBe(6)
      expect(fields.attribute_bonuses).toEqual({ constituicao: 2, sabedoria: 1, destreza: -1 })
      expect(fields.attribute_bonuses).toEqual(anao.attributeBonuses)
    })

    it("raca: dado ausente é omitido, não serializado como null/[]", () => {
      const fields = toSearchResult(Raca.find("anao")!, "racas").fields!

      // `vision_range` is NULL and `skill_bonuses` is `[]` in every race: the
      // keys must be absent, not `null`/`[]` (tokens with no answer).
      expect("vision_range" in fields).toBe(false)
      expect("skill_bonuses" in fields).toBe(false)
      // ...and the one type with no curated block (`tabela`) carries none.
      const tabela = toSearchResult(Tabela.find("jogatina_resultados")!, "tabelas")
      expect(tabela.fields).toBeUndefined()
      expect("fields" in tabela).toBe(false)
    })

    it("poder: efeito e pré-requisitos respondem 'o que este poder faz?'", () => {
      const poderoso = Poder.find("ataque_poderoso")!
      const fields = toSearchResult(poderoso, "poderes").fields!

      expect(fields.effects).toEqual([
        { type: "attack_penalty", value: -2, duration: "instantanea" },
        { type: "damage_improvement", value: 5, duration: "instantanea" },
      ])
      expect(fields.prerequisites).toEqual(poderoso.prerequisites)
      // A general power belongs to no class and no origin: keys stay absent.
      expect("class_id" in fields).toBe(false)
      expect("origin_id" in fields).toBe(false)
      // `costs` is `[]` for every power in the base: omitted, not `[]`.
      expect("costs" in fields).toBe(false)
    })

    it("poder: class_id liga o poder à classe (multi-hop)", () => {
      const fields = toSearchResult(Poder.find("ambidestria_guerreiro")!, "poderes").fields!
      expect(fields.class_id).toBe("guerreiro")
    })

    it("poder: `effects` normaliza as três formas que o banco tem", () => {
      // The `effects` column is an array (343 powers), a single object (331) or
      // a prose pointer (75). The getter is typed honestly (`PoderJsonValue`),
      // and the payload always publishes a list.
      const asArray = Poder.find("ataque_poderoso")!
      expect(Array.isArray(asArray.effects)).toBe(true)
      expect(toSearchResult(asArray, "poderes").fields!.effects).toHaveLength(2)

      const asObject = Poder.find("a_prova_de_tudo")!
      expect(Array.isArray(asObject.effects)).toBe(false)
      expect(typeof asObject.effects).toBe("object")
      const wrapped = toSearchResult(asObject, "poderes").fields!.effects as unknown[]
      expect(wrapped).toHaveLength(1)
      expect(wrapped[0]).toEqual(asObject.effects)
      expect((wrapped[0] as any).immunity_penalties).toHaveLength(4)

      const asProse = Poder.find("apostador")!
      expect(typeof asProse.effects).toBe("string")
      expect(asProse.effects).toBe("ver_description")
      expect(toSearchResult(asProse, "poderes").fields!.effects).toEqual(["ver_description"])
    })

    it("regra: `data` sai íntegro quando cabe nos caps", () => {
      const alcances = Regra.find("alcances")!
      const fields = toSearchResult(alcances, "regras").fields!

      // Nothing dropped for this rule — the block is the stored data verbatim.
      expect(fields.data).toEqual(alcances.data)
      expect(fields.truncated).toBeUndefined()

      // `critico` carries the optional rules from Heróis de Arton: cut, and flagged.
      const critico = toSearchResult(Regra.find("critico")!, "regras").fields!
      expect((critico.data as any).valores_padrao).toEqual({ margem_ameaca: 20, multiplicador: 2 })
      expect((critico.data as any).margens).toHaveLength(3)
      expect((critico.data as any).page).toBe(148)
      expect(critico.truncated).toContain("data")
    })

    it("arma: dano, tipo, crítico, alcance, peso e preço da Adaga", () => {
      const adaga = Arma.find("adaga")!
      const fields = toSearchResult(adaga, "armas").fields!

      expect(fields).toMatchObject({
        category: "simples",
        damage: "1d4",
        damage_type: "perfuracao",
        critical: "19",
        range: "curto",
        weight: 1,
        price: 2,
      })
      expect(fields.properties).toEqual(adaga.properties)
      // The cap did not bite: the properties are the stored descriptors.
      expect((fields.properties as unknown[])[0]).toMatchObject({ arremessavel: true })
      expect(fields.truncated).toBeUndefined()
    })

    it("armadura: a pergunta medida — penalidade e bônus da Cota de Malha", () => {
      // §18.4: "qual a penalidade de armadura da cota de malha?" was
      // unanswerable because the payload dropped the column.
      const cota = Armadura.find("cota_de_malha")!
      const fields = toSearchResult(cota, "armaduras").fields!

      expect(fields).toMatchObject({
        category: "pesada",
        defense_bonus: 6,
        armor_penalty: -2,
        weight: 5,
        price: 150,
      })
      expect(fields.properties).toEqual(cota.properties)
      expect(fields.truncated).toBeUndefined()
    })

    it("escudo: bônus, penalidade e as propriedades do escudo", () => {
      const escudo = Escudo.find("escudo_de_couro")!
      const fields = toSearchResult(escudo, "escudos").fields!

      expect(fields).toMatchObject({
        defense_bonus: 1,
        armor_penalty: -1,
        weight: 1,
        price: 3,
      })
      expect(fields.properties).toEqual(escudo.properties)
      expect(fields.properties).toMatchObject([{ bonus_defesa_contra_distancia: 2 }])
      expect("category" in fields).toBe(false) // shields have no category column
    })

    it("item: preço, peso, categoria e os efeitos do item", () => {
      const batata = Item.find("batata_valkariana")!
      const fields = toSearchResult(batata, "itens").fields!

      expect(fields).toMatchObject({ category: "alimentacao", price: 2, weight: 0.5 })
      expect(fields.effects).toEqual(batata.effects)
      expect(fields.effects).toMatchObject({ bonus: "+1d6", duracao: "até o fim do dia" })
    })

    it("pocao: custo em PM, categoria, preço e faixa de rolagem", () => {
      const pocao = Pocao.find("bola_de_fogo")!
      const fields = toSearchResult(pocao, "pocoes").fields!

      expect(fields).toMatchObject({
        pm_cost: 3,
        categoria: "medio",
        preco: 270,
        roll_min: 44,
        roll_max: 49,
      })
      // `aprimoramento` is NULL/empty for this potion: absent, not `""`.
      expect("aprimoramento" in fields).toBe(false)
    })

    it("acessorio_magico: tier, preço, rolagem e efeito", () => {
      const amuleto = AcessorioMagico.find("amuleto_da_robustez")!
      const fields = toSearchResult(amuleto, "acessorios_magicos").fields!

      expect(fields).toMatchObject({
        categoria: "medio",
        preco: 25500,
        roll_min: 59,
        roll_max: 64,
      })
      expect(fields.efeito).toEqual(amuleto.efeito)
      expect(fields.efeito).toMatchObject({ bonus_atributo: { constituicao: 2 } })
    })

    it("encantamento: categoria, restrição de escudo, custo de slot e pré-requisito", () => {
      const guardiao = Encantamento.find("guardiao")!
      const fields = toSearchResult(guardiao, "encantamentos").fields!

      expect(fields).toMatchObject({
        categoria: "armadura",
        // `false` is an answer ("serve em armadura, não só em escudo") — kept.
        escudo_only: false,
        conta_como_dois: true,
        prerequisitos: ["defensor"],
      })
      expect(fields.efeito).toEqual(guardiao.efeito)
    })

    it("melhoria: onde aplica, preço e efeito mecânico", () => {
      const macabra = Melhoria.find("macabra")!
      const fields = toSearchResult(macabra, "melhorias").fields!

      expect(fields.applicable_to).toEqual(["armaduras_escudos"])
      expect(fields.efeito).toEqual({ intimidacao_bonus: 2 })
      // A coluna `price` é NULL em todas as melhorias. O getter preserva o
      // NULL (antes coercionava para 0), então o bloco OMITE o campo: publicar
      // 0 seria declarar um valor ausente como se fosse um preço real.
      expect(fields.price).toBeUndefined()
      expect("price" in fields).toBe(false)
    })

    it("material_especial: modificador de preço e equipamentos aplicáveis", () => {
      const aco = MaterialEspecial.find("aco_rubi")!
      const fields = toSearchResult(aco, "materiais_especiais").fields!

      expect(fields.applicable_to).toEqual(["arma", "armadura_leve", "armadura_pesada", "escudo", "esoterico"])
      expect(fields.price_modifier).toEqual(aco.priceModifier)
      expect(fields.price_modifier).toMatchObject({ arma: 6000, escudo: 3000 })
    })

    it("pericia: atributo, treino, penalidade de armadura e usos", () => {
      const intimidacao = Pericia.find("intimidacao")!
      const fields = toSearchResult(intimidacao, "pericias").fields!

      expect(fields).toMatchObject({
        atributo: "CAR",
        trained_only: false,
        armor_penalty: false,
        resistance_skill: false,
      })
      const uses = fields.uses as Array<Record<string, unknown>>
      expect(uses).toHaveLength(intimidacao.uses.length)
      expect(uses[0]).toMatchObject({ name: "Assustar" })
      // The use descriptions are prose longer than the free-form string cap.
      expect(fields.truncated).toContain("uses")
    })

    it("condicao: família, efeitos e escalada (ausente quando NULL)", () => {
      const abalado = Condicao.find("abalado")!
      const fields = toSearchResult(abalado, "condicoes").fields!

      expect(fields.condition_type).toBe("medo")
      expect(fields.effects).toEqual(["-2 em testes de perícia"])
      // `escalates_to` is NULL for Abalado: absent, not `null`.
      expect("escalates_to" in fields).toBe(false)
    })

    it("magia: círculo, escola, execução, alcance, duração e alvo", () => {
      const bola = Magia.find("bola_de_fogo")!
      const fields = toSearchResult(bola, "magias").fields!

      expect(fields).toMatchObject({
        circle: "2",
        school: "evoc",
        execution: "padrão",
        range: "medio_30m_20q",
        duration: "instantânea",
      })
      // `Magia.toH()` publishes the target columns as one `target` object;
      // there is no top-level `target_amount` in the model, so none here.
      expect(fields.target).toEqual({ amount: null, upTo: false, type: "area" })
      expect(fields.effects).toEqual(bola.effects)
      expect(fields.enhancements).toHaveLength(bola.enhancements.length)
      expect((fields.enhancements as Array<Record<string, unknown>>)[0]).toMatchObject({
        cost: 2,
        type: "aumenta",
      })
    })

    it("divindade: título, energia, poderes concedidos, devotos e símbolo", () => {
      const khalmyr = Divindade.find("khalmyr")!
      const fields = toSearchResult(khalmyr, "divindades").fields!

      expect(fields).toMatchObject({
        title: "Deus da Justiça",
        energy: "positiva",
        preferred_weapon: "Espada longa",
        holy_symbol: "Espada sobreposta a uma balança",
      })
      expect(fields.granted_powers).toEqual(khalmyr.grantedPowers)
      expect(fields.devotees).toEqual(khalmyr.devotees)
      // The obligation is a 265-character paragraph: capped and announced.
      expect(fields.truncated).toContain("obligations_restrictions")
      expect((fields.obligations_restrictions as string).length).toBeLessThanOrEqual(
        FIELDS_RULE_STRING_MAX
      )
    })

    it("origem: benefícios, itens iniciais e poder único", () => {
      const acolito = Origem.find("acolito")!
      const fields = toSearchResult(acolito, "origens").fields!

      expect(fields.unique_power).toBe("membro_da_igreja")
      expect(fields.benefits).toEqual(acolito.benefits)
      expect(fields.benefits).toMatchObject({ skills: ["Cura", "Religião", "Vontade"] })
      expect(fields.items).toEqual(acolito.items)
    })

    it("os caps são respeitados por TODAS as entidades curadas", () => {
      for (const classe of Classe.all()) {
        const fields = toSearchResult(classe, "classes").fields!
        const skills = fields.skills as any
        expect(skills.mandatory.length).toBeLessThanOrEqual(FIELDS_SKILLS_MANDATORY_MAX)
        expect(skills.choose_from.length).toBeLessThanOrEqual(FIELDS_SKILLS_CHOOSE_FROM_MAX)
        expect((fields.progression as unknown[]).length).toBeLessThanOrEqual(FIELDS_PROGRESSION_MAX)
        expect(fields.truncated).toBeUndefined()
      }

      for (const poder of Poder.all()) {
        const fields = toSearchResult(poder, "poderes").fields
        if (!fields) continue // a power with no effects/prereqs/costs/class has nothing to expose
        for (const key of ["effects", "prerequisites", "costs"]) {
          const list = fields[key] as unknown[] | undefined
          if (list !== undefined) expect(list.length).toBeLessThanOrEqual(FIELDS_POWER_LIST_MAX)
        }
      }

      for (const regra of Regra.all()) {
        const fields = toSearchResult(regra, "regras").fields!
        if (!fields.data) continue
        const stats = audit(fields.data)
        expect(stats.maxKeys).toBeLessThanOrEqual(FIELDS_RULE_KEYS_MAX)
        expect(stats.maxItems).toBeLessThanOrEqual(FIELDS_RULE_ITEMS_MAX)
        expect(stats.maxDepth).toBeLessThanOrEqual(FIELDS_RULE_DEPTH_MAX - 1)
        expect(stats.maxString).toBeLessThanOrEqual(FIELDS_RULE_STRING_MAX)
      }

      for (const arma of Arma.all()) {
        const properties = toSearchResult(arma, "armas").fields!.properties as unknown[] | undefined
        if (properties) expect(properties.length).toBeLessThanOrEqual(FIELDS_PROPERTIES_MAX)
      }
      for (const armadura of Armadura.all()) {
        const properties = toSearchResult(armadura, "armaduras").fields!.properties as
          | unknown[]
          | undefined
        if (properties) expect(properties.length).toBeLessThanOrEqual(FIELDS_PROPERTIES_MAX)
      }
      for (const magia of Magia.all()) {
        const fields = toSearchResult(magia, "magias").fields!
        if (fields.enhancements) {
          expect((fields.enhancements as unknown[]).length).toBeLessThanOrEqual(
            FIELDS_MAGIA_ENHANCEMENTS_MAX
          )
        }
        if (fields.effects) {
          expect((fields.effects as unknown[]).length).toBeLessThanOrEqual(FIELDS_POWER_LIST_MAX)
        }
      }
      for (const pericia of Pericia.all()) {
        const uses = toSearchResult(pericia, "pericias").fields!.uses as unknown[] | undefined
        if (uses) expect(uses.length).toBeLessThanOrEqual(FIELDS_PERICIA_USES_MAX)
      }
      for (const divindade of Divindade.all()) {
        const fields = toSearchResult(divindade, "divindades").fields!
        if (fields.granted_powers) {
          expect((fields.granted_powers as unknown[]).length).toBeLessThanOrEqual(
            FIELDS_GRANTED_POWERS_MAX
          )
        }
      }
      for (const origem of Origem.all()) {
        const items = toSearchResult(origem, "origens").fields!.items as unknown[] | undefined
        if (items) expect(items.length).toBeLessThanOrEqual(FIELDS_ORIGEM_ITEMS_MAX)
      }
      for (const melhoria of Melhoria.all()) {
        const applicable = toSearchResult(melhoria, "melhorias").fields!.applicable_to as
          | unknown[]
          | undefined
        if (applicable) expect(applicable.length).toBeLessThanOrEqual(FIELDS_APPLICABLE_TO_MAX)
      }
    })

    it("o corte é anunciado em `truncated` (nunca silencioso)", () => {
      // The largest `effects` array has 13 entries; the block exposes 6.
      const sabor = Poder.find("ao_sabor_do_destino")!
      expect(Array.isArray(sabor.effects)).toBe(true)
      expect((sabor.effects as unknown[]).length).toBe(13)
      const fields = toSearchResult(sabor, "poderes").fields!
      expect((fields.effects as unknown[]).length).toBe(FIELDS_POWER_LIST_MAX)
      expect(fields.truncated).toContain("effects")

      // A 7 kB rule blob is cut, and says so; the result is much smaller.
      const ameacas = Regra.find("habilidades_gerais_de_ameacas")!
      const cut = toSearchResult(ameacas, "regras").fields!
      expect(cut.truncated).toContain("data")
      expect(JSON.stringify(cut.data).length).toBeLessThan(
        JSON.stringify(ameacas.data).length
      )
    })

    it("magia: a lista de aprimoramentos é cortada em 6 e anunciada", () => {
      const conjurar = Magia.find("conjurar_monstro")!
      expect(conjurar.enhancements.length).toBeGreaterThan(FIELDS_MAGIA_ENHANCEMENTS_MAX)
      const fields = toSearchResult(conjurar, "magias").fields!
      expect((fields.enhancements as unknown[]).length).toBe(FIELDS_MAGIA_ENHANCEMENTS_MAX)
      expect(fields.truncated).toContain("enhancements")
    })

    it("compactFields: corta a progressão da classe e o bloco original fica intacto", () => {
      const barbaro = Classe.find("barbaro")!
      const full = toSearchResult(barbaro, "classes").fields!
      expect((full.progression as unknown[]).length).toBe(FIELDS_PROGRESSION_MAX)

      const compact = compactFields(full)
      expect((compact.progression as unknown[]).length).toBe(FIELDS_PROGRESSION_COMPACT_MAX)
      // The first N levels are preserved verbatim — the answer to "what does the
      // class gain per level?" starts at level 1.
      expect(compact.progression).toEqual(
        (full.progression as unknown[]).slice(0, FIELDS_PROGRESSION_COMPACT_MAX)
      )
      expect((compact.progression as any[])[0]).toEqual({ level: 1, abilities: ["furia"] })
      expect(compact.truncated).toEqual(["progression"])
      // Everything else is untouched, and the library block was not mutated.
      expect(compact.skills).toEqual(full.skills)
      expect(compact.hit_points).toEqual(full.hit_points)
      expect((full.progression as unknown[]).length).toBe(FIELDS_PROGRESSION_MAX)
      expect(full.truncated).toBeUndefined()
    })

    it("compactFields: preserva os cortes já anunciados e não inventa `truncated`", () => {
      const withCut = compactFields({ progression: [1, 2], truncated: ["skills.choose_from"] })
      // Already short: nothing to cut, nothing added.
      expect(withCut).toEqual({ progression: [1, 2], truncated: ["skills.choose_from"] })

      const appended = compactFields({
        progression: Array.from({ length: FIELDS_PROGRESSION_MAX }, (_, i) => i + 1),
        truncated: ["effects"],
      })
      expect(appended.truncated).toEqual(["effects", "progression"])

      // A block without `progression` (raca/poder/regra) is returned unchanged.
      const semProgressao = { data: { page: 148 } }
      expect(compactFields(semProgressao)).toBe(semProgressao)
    })

    it("compactFields: corta aprimoramentos, usos e obrigações e omite devotos", () => {
      const magia = toSearchResult(Magia.find("bola_de_fogo")!, "magias").fields!
      const compactMagia = compactFields(magia)
      expect((compactMagia.enhancements as unknown[]).length).toBe(
        FIELDS_MAGIA_ENHANCEMENTS_COMPACT_MAX
      )
      expect((compactMagia.enhancements as unknown[])[0]).toEqual(
        (magia.enhancements as unknown[])[0]
      )
      expect(compactMagia.truncated).toContain("enhancements")
      // Library block untouched.
      expect((magia.enhancements as unknown[]).length).toBe(3)

      const pericia = toSearchResult(Pericia.find("acrobacia")!, "pericias").fields!
      const compactPericia = compactFields(pericia)
      expect((pericia.uses as unknown[]).length).toBe(FIELDS_PERICIA_USES_MAX)
      expect((compactPericia.uses as unknown[]).length).toBe(FIELDS_PERICIA_USES_COMPACT_MAX)
      expect(compactPericia.truncated).toContain("uses")

      const divindade = toSearchResult(Divindade.find("khalmyr")!, "divindades").fields!
      const compactDivindade = compactFields(divindade)
      // Flavour, not a rule: dropped whole from the search answer...
      expect("devotees" in compactDivindade).toBe(false)
      // ...but kept in the library block (and therefore in `get_entity`).
      expect(divindade.devotees).toBeDefined()
      expect(
        (compactDivindade.obligations_restrictions as string).length
      ).toBeLessThanOrEqual(FIELDS_DIVINDADE_OBLIGATIONS_COMPACT_MAX)
      expect(compactDivindade.truncated).toContain("devotees")
      expect(compactDivindade.truncated).toContain("obligations_restrictions")
    })

    it("o compacto do equipamento não corta o que já cabe", () => {
      for (const [model, table] of [
        [Arma.find("adaga")!, "armas"],
        [Armadura.find("cota_de_malha")!, "armaduras"],
        [Item.find("batata_valkariana")!, "itens"],
      ] as const) {
        const full = toSearchResult(model, table).fields!
        const compact = compactFields(full)
        expect(compact).toBe(full) // same object: nothing to cut, no invented flags
      }
    })

    it("o bloco é curado por tipo: só as chaves publicadas, e nunca a linha crua", () => {
      const samples: Array<[KnowledgeModelLike, string]> = [
        [Arma.find("adaga")!, "armas"],
        [Armadura.find("cota_de_malha")!, "armaduras"],
        [Escudo.find("escudo_de_couro")!, "escudos"],
        [Item.find("batata_valkariana")!, "itens"],
        [Pocao.find("bola_de_fogo")!, "pocoes"],
        [AcessorioMagico.find("amuleto_da_robustez")!, "acessorios_magicos"],
        [Encantamento.find("guardiao")!, "encantamentos"],
        [Melhoria.find("macabra")!, "melhorias"],
        [MaterialEspecial.find("aco_rubi")!, "materiais_especiais"],
        [Pericia.find("intimidacao")!, "pericias"],
        [Condicao.find("abalado")!, "condicoes"],
        [Magia.find("bola_de_fogo")!, "magias"],
        [Divindade.find("khalmyr")!, "divindades"],
        [Origem.find("acolito")!, "origens"],
        [Classe.find("barbaro")!, "classes"],
        [Raca.find("anao")!, "racas"],
        [Poder.find("ataque_poderoso")!, "poderes"],
        [Regra.find("critico")!, "regras"],
      ]
      for (const [model, table] of samples) {
        const result = toSearchResult(model, table)
        const allowed = [...CURATED_KEYS[result.type], "truncated"]
        for (const key of Object.keys(result.fields!)) {
          expect(allowed).toContain(key)
        }
        // Raw row columns that must never leak: identity, timestamps, prose.
        expect(result.fields).not.toHaveProperty("id")
        expect(result.fields).not.toHaveProperty("name")
        expect(result.fields).not.toHaveProperty("description")
        expect(result.fields).not.toHaveProperty("created_at")
        expect(result.fields).not.toHaveProperty("updated_at")
      }
    })

    it("modelo sem `toH()` não ganha bloco (nada é inventado)", () => {
      const stub: KnowledgeModelLike = {
        id: "x",
        name: "X",
        bookReferences: () => [],
      }
      const result = toSearchResult(stub, "classes")
      expect(result.type).toBe("classe")
      expect(result.fields).toBeUndefined()
    })
  })
})
