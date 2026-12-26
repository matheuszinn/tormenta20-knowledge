import { describe, expect, it } from "vitest"
import {
  casar,
  compararIndices,
  normalizar,
  sincronizar,
  type Arvore,
  type Regras,
} from "../../../scripts/sync-upstream.js"

const REGRAS: Regras = {
  caminhos: { "racas/kobold.json": "racas/kobolds.json" },
  chaves: { "*": { livro: "livro_id" }, racas: { devocao: "devotos" } },
  ortografia: { resistence: "resistance" },
  valores: { racas: { vision: { escuro: "visao_no_escuro" } } },
  sempreNosso: ["page", "livro_id"],
  preferirUpstream: [],
  preferirNosso: [{ registro: "racas/", campos: ["vision"], motivo: "conferido no livro" }],
}

const arvore = (registros: Record<string, unknown>): Arvore => new Map(Object.entries(registros)) as Arvore

const sincronizarUm = (base: unknown, nosso: unknown, deles: unknown, caminho = "magias/m.json", regras = REGRAS) => {
  const r = sincronizar(
    arvore(base === undefined ? {} : { [caminho]: base }),
    arvore({ [caminho]: nosso }),
    arvore({ [caminho]: deles }),
    regras,
  )
  return { r, final: r.escrever.get(caminho) }
}

describe("sync-upstream", () => {
  describe("normalizar", () => {
    it("aplica nomes de campo, ortografia e vocabulário do nosso projeto", () => {
      expect(
        normalizar(
          "racas/x.json",
          { livro: "a", devocao: ["b"], vision: "escuro", effects: [{ type: "resistence_test", resistence: "resistence em frase" }] },
          REGRAS,
        ),
      ).toEqual({
        livro_id: "a",
        devotos: ["b"],
        vision: "visao_no_escuro",
        effects: [{ type: "resistance_test", resistance: "resistence em frase" }],
      })
    })
  })

  describe("merge por campo", () => {
    it("traz o que só o upstream mudou e mantém o que só nós mudamos", () => {
      const { final } = sincronizarUm(
        { id: "m", name: "Velho", description: "antiga" },
        { id: "m", name: "Velho", description: "nossa" },
        { id: "m", name: "Novo", description: "antiga" },
      )
      expect(final).toEqual({ id: "m", name: "Novo", description: "nossa" })
    })

    it("preenche campo vazio ou ausente sem apagar campo só nosso", () => {
      const { final } = sincronizarUm({ id: "m" }, { id: "m", page: 10, effects: [] }, { id: "m", effects: [1], alcance: "curto" })
      expect(final).toEqual({ id: "m", page: 10, effects: [1], alcance: "curto" })
    })

    it("aceita o campo que o upstream esvaziou, se não mexemos nele", () => {
      const { final } = sincronizarUm(
        { id: "m", requirements: [1], alcance: "curto", preco: 1 },
        { id: "m", requirements: [1], alcance: "curto", preco: 2 },
        { id: "m", requirements: null, preco: null },
      )
      expect(final).toEqual({ id: "m", requirements: null, alcance: "curto", preco: 2 })
    })

    it("mantém o nosso e registra a divergência quando os dois mudaram", () => {
      const { r } = sincronizarUm({ id: "m", preco: 1 }, { id: "m", preco: 2 }, { id: "m", preco: 3 })
      expect(r.escrever.size).toBe(0)
      expect(r.mantidos).toEqual([{ registro: "magias/m.json", campo: "preco", nosso: 2, upstream: 3 }])
    })

    it("sem base comum usa o conteúdo do upstream, menos page, livro_id e exceções", () => {
      const { final, r } = sincronizarUm(
        undefined,
        { id: "m", description: "curta", page: 40, livro_id: "x", vision: "normal" },
        { id: "m", description: "completa", page: 38, livro: "y", vision: "escuro" },
        "racas/m.json",
      )
      expect(final).toEqual({ id: "m", description: "completa", page: 40, livro_id: "x", vision: "normal" })
      expect(r.substituidos.map((d) => d.campo)).toEqual(["description"])
      expect(r.mantidos.map((d) => d.campo)).toEqual(["vision"])
    })

    it("respeita preferirUpstream mesmo com base comum", () => {
      const regras = { ...REGRAS, preferirUpstream: [{ registro: "magias/m.json", campos: ["preco"], motivo: "livro" }] }
      const { final } = sincronizarUm({ id: "m", preco: 1 }, { id: "m", preco: 2 }, { id: "m", preco: 3 }, "magias/m.json", regras)
      expect(final).toEqual({ id: "m", preco: 3 })
    })

    it("combina listas de ids alteradas nos dois lados", () => {
      const { final } = sincronizarUm(
        { id: "m", powers: ["a", "b"] },
        { id: "m", powers: ["a", "b", "nosso"] },
        { id: "m", powers: ["a", "deles"] },
      )
      expect(final).toEqual({ id: "m", powers: ["a", "nosso", "deles"] })
    })
  })

  describe("ids", () => {
    const dir = "poderes/habilidades_de_classe"

    it("mantém o nosso id e ajusta as referências do upstream", () => {
      const base = { [`${dir}/barbaro/impeto.json`]: { id: "impeto", name: "Ímpeto" }, "classes/barbaro.json": { id: "barbaro", powers: ["impeto"] } }
      const r = sincronizar(
        arvore(base),
        arvore({
          [`${dir}/barbaro/impeto.json`]: { id: "impeto_barbaro", name: "Ímpeto" },
          "classes/barbaro.json": { id: "barbaro", powers: ["impeto_barbaro"] },
        }),
        arvore({ ...base, "classes/barbaro.json": { id: "barbaro", powers: ["impeto", "novo"] } }),
        REGRAS,
      )
      expect(r.escrever.get("classes/barbaro.json")).toEqual({ id: "barbaro", powers: ["impeto_barbaro", "novo"] })
      expect(r.mantidos).toEqual([])
    })

    it("aceita a correção de um id que ainda era o do upstream", () => {
      const caminho = `${dir}/bucaneiro/insolencia.json`
      const r = sincronizar(
        arvore({ [caminho]: { id: "insolenica" } }),
        arvore({ [caminho]: { id: "insolenica", page: 3 } }),
        arvore({ [caminho]: { id: "insolencia" } }),
        REGRAS,
      )
      expect(r.escrever.get(caminho)).toEqual({ id: "insolencia", page: 3 })
      expect(r.renomeados).toEqual([{ registro: caminho, de: "insolenica", para: "insolencia" }])
    })

    it("dá sufixo ao registro novo cujo id já tem dono aqui", () => {
      const r = sincronizar(
        arvore({}),
        arvore({ "poderes/habilidades_de_raca/pteros/ceus.json": { id: "ceus" } }),
        arvore({ "poderes/poderes_distincao/aeronauta/ceus.json": { id: "ceus" } }),
        REGRAS,
      )
      expect(r.escrever.get("poderes/poderes_distincao/aeronauta/ceus.json")).toEqual({ id: "ceus_aeronauta" })
    })
  })

  it("casa por caminho, id e nome, uma única vez por registro nosso", () => {
    const nossa = arvore({
      "racas/kobolds.json": { id: "kobolds" },
      "equipamentos/armaduras/leves/ossos.json": { id: "ossos" },
      "magias/a.json": { id: "a", name: "Força da Natureza" },
    })
    const outra = arvore({
      "racas/kobold.json": { id: "kobold" },
      "equipamentos/armaduras/ossos.json": { id: "ossos" },
      "magias/a.json": { id: "a", name: "Força da Natureza" },
      "magias/a_herois.json": { id: "a_herois", name: "Força da Natureza" },
    })
    expect([...casar(outra, nossa, REGRAS)]).toEqual([
      ["racas/kobold.json", "racas/kobolds.json"],
      ["magias/a.json", "magias/a.json"],
      ["equipamentos/armaduras/ossos.json", "equipamentos/armaduras/leves/ossos.json"],
    ])
  })

  it("não apaga o que o upstream removeu e separa o que é só nosso", () => {
    const r = sincronizar(
      arvore({ "regras/a.json": { id: "a" } }),
      arvore({ "regras/a.json": { id: "a" }, "regras/b.json": { id: "b" } }),
      arvore({}),
      REGRAS,
    )
    expect(r).toMatchObject({ removidosLa: ["regras/a.json"], soNossos: ["regras/b.json"] })
    expect(r.escrever.size).toBe(0)
  })

  it("separa termo novo de paginação diferente no índice", () => {
    const r = compararIndices([{ termo: "Adaga", pagina: 152 }], [{ termo: "adaga", pagina: 146 }, { termo: "Zumbi", pagina: 1 }])
    expect(r.termosNovos.map((e) => e.termo)).toEqual(["Zumbi"])
    expect(r.outraPagina).toEqual([{ termo: "adaga", nossas: [152], upstream: 146 }])
  })
})
