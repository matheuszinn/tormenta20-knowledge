/**
 * Busca para perguntas vagas (2026-12): ranking por relevância, desempate por
 * nome, plural/singular, erro de digitação, filtros de criatura e as regras
 * novas do interpretador. Tudo contra o banco real.
 */

import Database from "better-sqlite3"
import { resolve } from "node:path"
import { describe, expect, it } from "vitest"

import { searchKnowledge } from "../../../src/ts/knowledge/index.js"
import { interpretQuestion } from "../../../src/ts/knowledge/interpreter.js"
import {
  expandSlotsWithVocabulary,
  inflectionVariants,
  isOneTypoAway,
} from "../../../src/ts/knowledge/query.js"
import { resolveCreatureFilter } from "../../../src/ts/knowledge/creature.js"
import { callTool } from "../../../src/ts/mcp/tools/index.js"

const db = new Database(resolve(import.meta.dirname, "../../../db/tormenta20.sqlite3"), { readonly: true })
const count = (sql: string): number => (db.prepare(sql).get() as { n: number }).n
const ids = (response: { results: { type: string; id: string }[] }): string[] =>
  response.results.map((result) => `${result.type}:${result.id}`)

describe("plural e singular", () => {
  it("gera as formas regulares", () => {
    expect(inflectionVariants("zumbis")).toContain("zumbi")
    expect(inflectionVariants("dragoes")).toContain("dragao")
    expect(inflectionVariants("animais")).toContain("animal")
    expect(inflectionVariants("dragao")).toContain("dragoes")
    expect(inflectionVariants("aliado")).toContain("aliados")
  })

  it("só usa a forma que existe no dado", () => {
    const vocabulary = new Set(["zumbi"])
    expect(expandSlotsWithVocabulary([["zumbis"]], vocabulary)).toEqual([["zumbis", "zumbi"]])
    expect(expandSlotsWithVocabulary([["intel"]], vocabulary)).toEqual([["intel"]])
  })

  it("acha o singular a partir do plural", () => {
    expect(ids(searchKnowledge({ query: "zumbis", types: ["criatura"], limit: 3 }))[0]).toBe("criatura:zumbi")
  })
})

describe("erro de digitação", () => {
  it("aceita uma troca, uma inversão ou uma letra a mais ou a menos no meio", () => {
    expect(isOneTypoAway("destresa", "destreza")).toBe(true)
    expect(isOneTypoAway("furtivdade", "furtividade")).toBe(true)
    expect(isOneTypoAway("itnimidacao", "intimidacao")).toBe(true)
    expect(isOneTypoAway("intimidacaox", "intimidacao")).toBe(false)
  })

  it("não trata palavra cortada como erro de digitação", () => {
    expect(isOneTypoAway("intimida", "intimidar")).toBe(false)
    expect(searchKnowledge({ query: "intimida" }).total).toBe(0)
    expect(searchKnowledge({ query: "intel" }).total).toBe(0)
  })

  it("corrige só a palavra que não existe no dado", () => {
    expect(ids(searchKnowledge({ query: "furtivdade", limit: 1 }))).toEqual(["pericia:furtividade"])
    expect(searchKnowledge({ query: "xyzzy123" }).total).toBe(0)
  })
})

describe("ranking e desempate por nome", () => {
  it("põe primeiro o nome que começa com o termo, depois o mais curto", () => {
    const top = ids(searchKnowledge({ query: "zumbi", types: ["criatura"], limit: 5 }))
    expect(top[0]).toBe("criatura:zumbi")
    expect(top[1]).toBe("criatura:zumbi_peconha")
  })

  it("uma palavra comum no nome não vence a descrição que casa a pergunta toda", () => {
    const top = ids(searchKnowledge({ query: "bicho que finge ser um baú", types: ["criatura"], limit: 3 }))
    expect(top[0]).toBe("criatura:mimico")
  })

  it("é determinístico", () => {
    const query = { query: "monstro que deixa as pessoas virarem estátua", limit: 20 }
    expect(ids(searchKnowledge(query))).toEqual(ids(searchKnowledge(query)))
  })
})

describe("filtros de criatura", () => {
  it("lista por ND sem texto e bate com o banco", () => {
    const response = searchKnowledge({ query: "", ndMin: 5, bookIds: ["ameacas_de_arton"], limit: 50 })
    expect(response.total).toBe(count("select count(*) n from ameacas where nd >= 5 and livro_id = 'ameacas_de_arton'"))
    expect(response.results.every((result) => result.type === "criatura")).toBe(true)
    expect(response.results.every((result) => result.matchedBy.join() === "structured")).toBe(true)
  })

  it("filtra pelo tipo da ficha, com ou sem acento e hífen", () => {
    const expected = count("select count(*) n from ameacas where tipo = 'Morto-vivo'")
    expect(searchKnowledge({ query: "", creatureType: "Morto-vivo" }).total).toBe(expected)
    expect(searchKnowledge({ query: "", creatureType: "morto vivo" }).total).toBe(expected)
  })

  it("filtra pelo deslocamento e combina com texto", () => {
    const flying = count("select count(*) n from ameacas where json_extract(deslocamento, '$.voo') is not null")
    expect(searchKnowledge({ query: "", movement: "voo" }).total).toBe(flying)
    const response = searchKnowledge({ query: "paralisa", movement: "voo", limit: 50 })
    expect(response.total).toBeGreaterThan(0)
    expect(response.total).toBeLessThan(flying)
  })

  it("recusa valor fora da lista e ND invertido", () => {
    expect(() => resolveCreatureFilter({ creatureType: "dragão" })).toThrow(RangeError)
    expect(() => resolveCreatureFilter({ movement: "corrida" })).toThrow(RangeError)
    expect(() => resolveCreatureFilter({ ndMin: 5, ndMax: 2 })).toThrow(RangeError)
    expect(() => resolveCreatureFilter({ ndMin: -1 })).toThrow(RangeError)
    expect(resolveCreatureFilter({})).toBeNull()
  })

  it("sem filtro, a consulta vazia continua sendo erro", () => {
    expect(() => searchKnowledge({ query: "" })).toThrow(RangeError)
  })

  it("pelo MCP, valor inválido é INVALID_INPUT e não erro interno", async () => {
    for (const args of [{ query: "", creatureType: "xx" }, { query: "", ndMin: 3, ndMax: 1 }]) {
      const result = await callTool("search_knowledge", args)
      expect(result.isError).toBe(true)
      expect(JSON.parse(result.content[0]?.text ?? "{}").error).toBe("INVALID_INPUT")
    }
    const ok = await callTool("search_knowledge", { query: "", ndMin: 20 })
    expect(ok.isError).not.toBe(true)
  })
})

describe("interpretador: criaturas e tipo na pergunta", () => {
  it("transforma voo, ND e tipo da ficha em filtro", () => {
    expect(interpretQuestion("monstro que voa")?.args).toEqual({ query: "", types: ["criatura"], movement: "voo" })
    expect(interpretQuestion("criaturas de nd 5 ou mais")?.args).toEqual({ query: "", types: ["criatura"], ndMin: 5 })
    expect(interpretQuestion("monstro nd até 3")?.args).toEqual({ query: "", types: ["criatura"], ndMax: 3 })
    expect(interpretQuestion("monstro que paralisa e voa")?.args).toEqual({
      query: "paralisa",
      types: ["criatura"],
      movement: "voo",
    })
  })

  it("bicho de estimação não é ficha de criatura", () => {
    expect(interpretQuestion("ter um bicho de estimação")?.args["types"]).toBeUndefined()
  })

  it("usa o tipo nomeado em qualquer posição e o mais específico", () => {
    expect(interpretQuestion("ferramenta para arrombar cadeado")?.args["types"]).toEqual(["item"])
    expect(interpretQuestion("item litúrgico de sszzaas")?.args["types"]).toEqual(["item_liturgico"])
  })
})
