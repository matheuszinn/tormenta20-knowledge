import { describe, it, expect } from "vitest"
import { Municao } from "../../../src/ts/models/municao.js"
import { Arma } from "../../../src/ts/models/arma.js"
import { Escudo } from "../../../src/ts/models/escudo.js"
import { Armadura } from "../../../src/ts/models/armadura.js"
import { Melhoria } from "../../../src/ts/models/melhoria.js"
import { MaterialEspecial } from "../../../src/ts/models/material_especial.js"
import { Divindade } from "../../../src/ts/models/divindade.js"

describe("Municao", () => {
  it("loads the nine ammunition packs", () => {
    expect(Municao.count()).toBe(9)
  })

  it("reads the pack of arrows", () => {
    const flechas = Municao.find("flechas")!
    expect(flechas.quantidade).toBe(20)
    expect(flechas.armasCompativeis).toContain("arco_longo")
    expect(flechas.especial).toEqual({ recarregar: "acao_livre" })
  })

  it("finds the ammunition a weapon fires", () => {
    expect(Municao.paraArma("arco_longo").all().map((m) => m.id)).toContain("flechas")
  })
})

describe("colunas novas dos equipamentos", () => {
  it("links a weapon to its ammunition", () => {
    const arco = Arma.find("arco_longo")!
    expect(arco.ammunition).toBe("flechas")
    expect(arco.rangedSubtype).toBe("disparo")
    expect(Municao.find(arco.ammunition!)).not.toBeNull()
  })

  it("reads the shield attack, category and don time", () => {
    const broquel = Escudo.find("broquel")!
    expect(broquel.category).toBe("leve")
    expect(broquel.donTime).toBe("acao_movimento")
    expect(broquel.attack).toMatchObject({ dano: "1d4", tipo_dano: "impacto" })
  })

  it("reads the armor don time and sleep fatigue", () => {
    const completa = Armadura.find("armadura_completa")!
    expect(completa.donTime).not.toBeNull()
    expect(completa.sleepFatigued).toBe(true)
  })

  it("normalizes melhoria prerequisites to a list, whatever the spelling", () => {
    expect(Melhoria.find("balistico")!.prerequisites).toEqual(["reforcada"])
    expect(Melhoria.find("penetrante")!.prerequisites).toEqual(["cruel"])
  })

  it("reads the appearance and origin of a special material", () => {
    const aco = MaterialEspecial.find("aco_rubi")!
    expect(aco.appearance).toMatch(/vidro avermelhado/)
    expect(aco.origin).toMatch(/Tormenta/)
  })

  it("keeps rare keys in data", () => {
    expect(Divindade.find("valkaria")!.data).toHaveProperty("devotees_note")
  })
})
