import { describe, it, expect } from "vitest"
import { evaluateEligibility, type CharacterProfile } from "../../../src/ts/knowledge/eligibility.js"
import { raceGrants } from "../../../src/ts/knowledge/race-grants.js"
import { Item } from "../../../src/ts/models/item.js"
import { Magia } from "../../../src/ts/models/magia.js"
import { Melhoria } from "../../../src/ts/models/melhoria.js"
import { Poder } from "../../../src/ts/models/poder.js"

const poder = (id: string, character: CharacterProfile) =>
  evaluateEligibility("poderes", Poder.find(id)!.toH(), character, raceGrants())

/** Registro mínimo para casos de borda que a base não isola num único poder. */
const sintetico = (plain: Record<string, unknown>, character: CharacterProfile) =>
  evaluateEligibility("poderes", plain, character, new Map())

describe("evaluateEligibility — habilidade racial", () => {
  it("cumpre quando a raça do personagem concede a habilidade", () => {
    expect(poder("pequeno_e_rechonchudo", { raca: "hynne" })).toEqual({ eligibility: "cumpre", unmetRequirements: [] })
  })

  it("não cumpre em outra raça, citando quem concede", () => {
    const result = poder("pequeno_e_rechonchudo", { raca: "humano" })
    expect(result.eligibility).toBe("nao_cumpre")
    expect(result.unmetRequirements[0]!.motivo).toContain("hynne")
  })

  it("não classifica sem raça no personagem", () => {
    expect(poder("pequeno_e_rechonchudo", { nivel: 3 }).eligibility).toBe("nao_classificado")
  })
})

describe("evaluateEligibility — colunas do registro", () => {
  it("compara a divindade do poder concedido", () => {
    expect(poder("golpista_divino", { divindade: "hyninn" }).eligibility).toBe("cumpre")
    expect(poder("golpista_divino", { divindade: "khalmyr" }).eligibility).toBe("nao_cumpre")
    expect(poder("golpista_divino", { raca: "humano" }).eligibility).toBe("nao_classificado")
  })

  it("compara class_id e deixa a perícia treinada sem classificar", () => {
    const ladino = poder("vestido_para_a_ocasiao", { classes: [{ id: "ladino", nivel: 3 }] })
    expect(ladino.eligibility).toBe("nao_classificado")
    expect(ladino.unmetRequirements).toHaveLength(1)
    expect(ladino.unmetRequirements[0]!.estado).toBe("nao_classificado")
    expect(poder("vestido_para_a_ocasiao", { classes: [{ id: "bardo", nivel: 3 }] }).eligibility).toBe("nao_cumpre")
  })

  it("não classifica classe variante da classe exigida, sem nunca negar", () => {
    const result = poder("vestido_para_a_ocasiao", { classes: [{ id: "ventanista", nivel: 3 }] })
    expect(result.eligibility).toBe("nao_classificado")
    expect(result.unmetRequirements.map((u) => u.motivo)).toContain(
      "classe variante de ladino (ventanista): confira se a variante mantém o poder"
    )
  })

  it("no nível de classe, a variante só nega quando o nível não basta", () => {
    const req = { prerequisites: [{ type: "class_lvl", sub_type: "hard", class: "ladino", value: 5 }] }
    const nivel = (n: number) => sintetico(req, { classes: [{ id: "ventanista", nivel: n }] })
    expect(nivel(5).eligibility).toBe("nao_classificado")
    expect(nivel(5).unmetRequirements[0]!.motivo).toContain("classe variante de ladino (ventanista)")
    expect(nivel(4).eligibility).toBe("nao_cumpre")
  })

  it("não classifica origem nem distinção", () => {
    expect(sintetico({ origin_id: "nobre" }, { raca: "humano" }).eligibility).toBe("nao_classificado")
    expect(sintetico({ distincao_id: "bufao_de_hyninn" }, { raca: "humano" }).eligibility).toBe("nao_classificado")
  })
})

describe("evaluateEligibility — pré-requisitos", () => {
  it("compara nível de classe com motivo legível", () => {
    const result = poder("acelerar_sacrario", { classes: [{ id: "frade", nivel: 3 }] })
    expect(result.eligibility).toBe("nao_cumpre")
    expect(result.unmetRequirements.map((u) => u.motivo)).toContain("exige nível 5 de frade (o personagem tem 3)")
    expect(poder("acelerar_sacrario", { classes: [{ id: "frade", nivel: 5 }] }).eligibility).toBe("cumpre")
  })

  it("não classifica nível de classe quando o personagem não informa classe", () => {
    expect(poder("acelerar_sacrario", { raca: "humano" }).eligibility).toBe("nao_classificado")
  })

  it("trata divindade coringa sem nunca negar", () => {
    const req = (divinity: string) => ({ prerequisites: [{ type: "devotee_of_divinity", sub_type: "hard", divinity }] })
    expect(sintetico(req("qualquer"), { divindade: "azgher" }).eligibility).toBe("cumpre")
    expect(sintetico(req("qualquer"), { raca: "humano" }).eligibility).toBe("nao_classificado")
    expect(
      sintetico(req("qualquer_uma_de_paladino_exceto_Lena_e_Marah"), { divindade: "azgher" }).eligibility
    ).toBe("nao_classificado")
    // `arton` não é um id de divindade: não há com o que comparar.
    expect(sintetico(req("arton"), { divindade: "azgher" }).eligibility).toBe("nao_classificado")
    expect(sintetico(req("allihanna"), { divindade: "azgher" }).eligibility).toBe("nao_cumpre")
  })

  it("compara raça, sem negar por valor que não é raça da base nem ignorar `note`", () => {
    const req = (race: unknown, note?: string) => ({
      prerequisites: [{ type: "race", sub_type: "hard", race, ...(note ? { note } : {}) }],
    })
    expect(sintetico(req(["anao", "hobgoblin"]), { raca: "anao" }).eligibility).toBe("cumpre")
    expect(sintetico(req(["anao", "hobgoblin"]), { raca: "humano" }).eligibility).toBe("nao_cumpre")
    expect(sintetico(req("nao_humano"), { raca: "elfo" }).eligibility).toBe("nao_classificado")
    expect(sintetico(req("suraggel"), { raca: "aggelus" }).eligibility).toBe("nao_classificado")
    expect(sintetico(req("qareen", "qareen da Luz"), { raca: "qareen" }).eligibility).toBe("nao_classificado")
    expect(sintetico(req("qareen", "qareen da Luz"), { raca: "humano" }).eligibility).toBe("nao_cumpre")
  })

  it("conta meio-elfo como elfo e meio-orc como orc", () => {
    expect(poder("arquearia_elfica", { raca: "meio_elfo" }).eligibility).toBe("cumpre")
    const orc = { prerequisites: [{ type: "race", sub_type: "hard", race: "orc" }] }
    expect(sintetico(orc, { raca: "meio_orc" }).eligibility).toBe("cumpre")
    expect(poder("duas_cabecas", { raca: "meio_orc" }).eligibility).toBe("cumpre")
  })

  it("não classifica raça derivada cuja base não foi conferida", () => {
    const result = poder("arquearia_elfica", { raca: "elfo_do_mar" })
    expect(result.eligibility).toBe("nao_classificado")
    expect(result.unmetRequirements.map((u) => u.motivo)).toContain(
      "elfo_do_mar pode contar como elfo; o livro não foi conferido"
    )
  })

  it("não classifica nível de personagem para quem só informa a raça", () => {
    expect(poder("a_pessoa_certa_para_o_trabalho", { raca: "humano" }).eligibility).toBe("nao_classificado")
  })

  it("sem classe dona, usa a soma das classes quando `nivel` é omitido", () => {
    const req = { prerequisites: [{ type: "character_lvl", sub_type: "hard", value: 20 }] }
    const classes = [{ id: "ladino", nivel: 12 }, { id: "bardo", nivel: 8 }]
    expect(sintetico(req, { classes }).eligibility).toBe("cumpre")
    expect(sintetico(req, { nivel: 19 }).eligibility).toBe("nao_cumpre")
  })

  it("com classe dona, `character_lvl` é o nível nessa classe", () => {
    const multiclasse = poder("virar_a_casaca", {
      classes: [{ id: "ladino", nivel: 1 }, { id: "guerreiro", nivel: 6 }],
    })
    expect(multiclasse.eligibility).toBe("nao_cumpre")
    expect(multiclasse.unmetRequirements.map((u) => u.motivo)).toContain(
      "exige nível 7 de ladino (o personagem tem 1)"
    )
    expect(poder("virar_a_casaca", { classes: [{ id: "ladino", nivel: 7 }] }).eligibility).not.toBe("nao_cumpre")
    expect(poder("virar_a_casaca", { classes: [{ id: "ventanista", nivel: 7 }] }).eligibility).toBe("nao_classificado")
  })

  it("com classe dona e sem classes no personagem, o nível de personagem ainda nega", () => {
    expect(poder("virar_a_casaca", { nivel: 6 }).eligibility).toBe("nao_cumpre")
    expect(poder("virar_a_casaca", { nivel: 7 }).eligibility).toBe("nao_classificado")
  })

  it("magia nunca é cumpre nem nao_cumpre: depende de conjurar ou de item", () => {
    const magia = Magia.find("disfarce_ilusorio")!.toH()
    const result = evaluateEligibility("magias", magia, { classes: [{ id: "guerreiro", nivel: 1 }] }, raceGrants())
    expect(result.eligibility).toBe("nao_classificado")
    expect(result.unmetRequirements).toEqual([
      {
        requisito: { magia: "disfarce_ilusorio" },
        estado: "nao_classificado",
        motivo: "exige lançar a magia (classe conjuradora e círculo); também pode vir de um item",
      },
    ])
  })

  it("nunca nega por tipo não canônico", () => {
    const result = poder("cavaleiro_sagrado", { divindade: "khalmyr" })
    expect(result.eligibility).toBe("nao_classificado")
    expect(result.unmetRequirements.every((u) => u.estado === "nao_classificado")).toBe(true)
  })

  it("não classifica requisito em texto", () => {
    const result = poder("cabriolas_de_bobo", { divindade: "khalmyr" })
    expect(result.eligibility).toBe("nao_classificado")
    expect(result.unmetRequirements.map((u) => u.requisito)).toContain("devoto de Hyninn")
  })

  it("não classifica o requisito de outras tabelas", () => {
    const comRequisito = Melhoria.all().find((m) => m.prerequisites.length > 0)!
    expect(evaluateEligibility("melhorias", comRequisito.toH(), {}, raceGrants()).eligibility).toBe("nao_classificado")
    expect(sintetico({ prerequisito: "templo" }, {}).eligibility).toBe("nao_classificado")
    expect(sintetico({ prerequisites: "ver_texto" }, {}).eligibility).toBe("nao_classificado")
  })

  it("um requisito não cumprido prevalece sobre o não classificado", () => {
    const result = poder("acelerar_sacrario", { classes: [{ id: "bardo", nivel: 3 }] })
    expect(result.eligibility).toBe("nao_cumpre")
  })

  it("cumpre registro sem requisito nenhum", () => {
    const bandana = Item.find("bandana")!.toH()
    expect(evaluateEligibility("itens", bandana, {}, raceGrants())).toEqual({ eligibility: "cumpre", unmetRequirements: [] })
  })
})
