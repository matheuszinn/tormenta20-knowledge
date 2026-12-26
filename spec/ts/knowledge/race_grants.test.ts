import { describe, it, expect } from "vitest"
import { raceGrants } from "../../../src/ts/knowledge/race-grants.js"
import { Poder } from "../../../src/ts/models/poder.js"

describe("raceGrants", () => {
  it("marca como fixa a habilidade listada em racial_abilities", () => {
    expect(raceGrants().get("pequeno_e_rechonchudo")).toEqual([{ raca: "hynne", forma: "fixa" }])
  })

  it("usa a pasta (data.race) quando nenhuma raça cita a habilidade", () => {
    expect(raceGrants().get("carisma_por_enganacao")).toEqual([{ raca: "nagah", forma: "fixa" }])
  })

  it("marca como troca a opção de ability_swap, sem somar a pasta", () => {
    expect(raceGrants().get("heranca_de_werra")).toEqual([
      { raca: "aggelus", forma: "troca" },
      { raca: "sulfure", forma: "troca" },
    ])
  })

  it("marca como escolha a habilidade de available_chosen_abilities", () => {
    expect(raceGrants().get("voo_de_duende")).toEqual([{ raca: "duende", forma: "escolha" }])
  })

  it("cobre todas as 262 habilidades de raça", () => {
    const habilidades = Poder.byType("habilidade_de_raca").all()
    expect(habilidades).toHaveLength(262)
    expect(habilidades.filter((p) => !raceGrants().get(p.id)?.length).map((p) => p.id)).toEqual([])
  })
})
