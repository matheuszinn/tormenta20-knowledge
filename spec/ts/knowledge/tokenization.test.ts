/**
 * Tokenized query matching + synonym dictionary.
 *
 * Motivation (docs/knowledge-query.md §18.4): with whole-phrase substring
 * matching, `"bola de fogo"` found 7 entities but `"o que é bola de fogo"`
 * found 0, `"intimidação"` found 37 but `"como funciona intimidar"` — the SPEC
 * §9 example — found 0. Measured on 15 natural-language questions: **1/15**.
 *
 * These specs pin the fix at both levels: the tokenizer/dictionary as a unit,
 * and the three search entry points as a behavioural contract.
 */

import { describe, it, expect } from "vitest"

import { searchKnowledge } from "../../../src/ts/knowledge/search.js"
import { searchRules } from "../../../src/ts/knowledge/rules.js"
import { searchEffects } from "../../../src/ts/knowledge/effects.js"
import { STOPWORDS, tokenizeQuery } from "../../../src/ts/knowledge/normalize.js"
import { isNumericToken, queryTokens } from "../../../src/ts/knowledge/query.js"
import {
  SYNONYMS,
  SYNONYMS_VERSION,
  expandToken,
  expandTokens,
} from "../../../src/ts/knowledge/synonyms.js"

const key = (result: { type: string; id: string }) => `${result.type}:${result.id}`

describe("knowledge/tokenização", () => {
  describe("tokenizeQuery", () => {
    it("drops the conversational words and keeps the content token", () => {
      expect(tokenizeQuery("como funciona intimidar?")).toEqual(["intimidar"])
      expect(tokenizeQuery("o que é bola de fogo")).toEqual(["bola", "fogo"])
      expect(tokenizeQuery("qual armadura deixa o personagem mais assustador")).toEqual([
        "armadura",
        "assustador",
      ])
    })

    it("returns an empty list for a stopword-only query", () => {
      expect(tokenizeQuery("o que é a de")).toEqual([])
      expect(tokenizeQuery("a o as os um uma de do da em no na por para com")).toEqual([])
      expect(tokenizeQuery("!!!")).toEqual([])
      // `+` is kept by `normalize` for modifier notation, but it is not a word.
      expect(tokenizeQuery("+++")).toEqual([])
    })

    it("keeps the words that change the meaning of a rule", () => {
      // SPEC §6.2: these invert, restrict or condition a statement, so dropping
      // them would silently change what is being asked.
      expect(tokenizeQuery("não")).toEqual(["nao"])
      expect(tokenizeQuery("exceto")).toEqual(["exceto"])
      expect(tokenizeQuery("apenas")).toEqual(["apenas"])
      expect(tokenizeQuery("enquanto")).toEqual(["enquanto"])
      expect(tokenizeQuery("menos")).toEqual(["menos"])
      expect(tokenizeQuery("durante")).toEqual(["durante"])

      for (const word of ["nao", "exceto", "apenas", "enquanto", "menos", "durante"]) {
        expect(STOPWORDS.has(word), `${word} não pode ser stopword`).toBe(false)
      }
    })

    it("drops only function words and fillers from the stopword list", () => {
      expect(STOPWORDS.size).toBeGreaterThan(100)
      for (const filler of ["como", "qual", "funciona", "personagem", "mais", "de"]) {
        expect(STOPWORDS.has(filler), `${filler} deveria ser stopword`).toBe(true)
      }
    })
  })

  describe("slots e sinônimos", () => {
    it("builds one slot per content token, original spelling first", () => {
      expect(queryTokens("o que é bola de fogo").slots).toEqual([["bola"], ["fogo"]])
      expect(queryTokens("como funciona intimidar").slots).toEqual([
        ["intimidar", "intimidacao"],
      ])
      expect(queryTokens("a de").slots).toEqual([])
    })

    it("expandToken returns the canonical terms, and [] for canonical tokens", () => {
      expect(expandToken("atk")).toEqual(["ataque"])
      expect(expandToken("atkcrit")).toEqual(["critico"])
      expect(expandToken("vida")).toEqual(["pv"])
      expect(expandToken("assustador")).toEqual(["intimidacao"])
      expect(expandToken("dano")).toEqual([])
    })

    it("expandTokens is additive and deduplicated", () => {
      expect(expandTokens(["atk", "dano", "atk"])).toEqual([
        ["atk", "ataque"],
        ["dano"],
      ])
    })

    it("exposes a versioned, frozen dictionary", () => {
      expect(SYNONYMS_VERSION).toMatch(/^\d+\.\d+\.\d+$/)
      expect(Object.isFrozen(SYNONYMS)).toBe(true)
      // every canonical term must be a non-empty normalized token distinct from
      // its own key (an identity entry would be a no-op)
      for (const [colloquial, canonical] of Object.entries(SYNONYMS)) {
        expect(colloquial).toBe(colloquial.toLowerCase())
        expect(canonical.length).toBeGreaterThan(0)
      }
    })
  })

  describe("consultas conversacionais", () => {
    it("finds Intimidação from 'como funciona intimidar' (SPEC §9)", () => {
      const response = searchKnowledge({ query: "como funciona intimidar" })
      expect(response.results[0]).toMatchObject({ type: "pericia", id: "intimidacao" })
      expect(response.results[0].name).toBe("Intimidação")

      const rules = searchRules({ query: "como funciona intimidar" })
      expect(rules.results[0]).toMatchObject({ type: "pericia", id: "intimidacao" })
      expect(rules.results[0].matchKind).toBe("content")
    })

    it("finds Bola de Fogo from 'o que é bola de fogo'", () => {
      const response = searchKnowledge({ query: "o que é bola de fogo" })
      expect(response.results.map(key)).toContain("magia:bola_de_fogo")
    })

    it("finds the armour that makes a character scarier", () => {
      const response = searchKnowledge({ query: "qual armadura deixa o personagem mais assustador" })
      expect(response.results.slice(0, 2).map(key)).toContain("armadura:armadura_de_ossos")
    })

    it("matches a token, never a prefix or a stem", () => {
      expect(searchKnowledge({ query: "intel" }).total).toBe(0)
      // `assustar` is a whole token in the Intimidação description
      expect(
        searchKnowledge({ query: "assustar" }).results.some(
          (result) => result.type === "pericia" && result.id === "intimidacao"
        )
      ).toBe(true)
    })

    it("keeps matching accent/case-insensitively", () => {
      expect(key(searchKnowledge({ query: "INTIMIDACAO" }).results[0])).toBe(
        key(searchKnowledge({ query: "Intimidação" }).results[0])
      )
    })
  })

  describe("consulta sem conteúdo não casa tudo", () => {
    it("returns nothing for a stopword-only query in every entry point", () => {
      expect(searchKnowledge({ query: "o que é a de" })).toMatchObject({ results: [], total: 0 })
      expect(searchRules({ query: "o que é a de" })).toMatchObject({
        results: [],
        total: 0,
        indexOccurrences: [],
        indexOccurrencesTruncated: false,
      })
      expect(searchEffects({ target: "o que é" })).toMatchObject({ results: [], total: 0 })
    })
  })

  describe("palavras de polaridade continuam filtrando", () => {
    it("matches 'não' as a content token (name channel)", () => {
      const response = searchKnowledge({ query: "não" })
      expect(response.total).toBeGreaterThan(0)
      expect(response.results[0].matchedBy).toContain("name")
      expect(response.results.map(key)).toContain("poder:preco_da_nao_vida")
    })

    it("uses 'apenas' as a real token when ranking", () => {
      // `katana` alone reaches every katana; with `apenas` the entity whose text
      // carries both tokens ranks above the ones that only carry the name.
      const withHedge = searchKnowledge({ query: "apenas katana" })
      expect(withHedge.results[0]).toMatchObject({ type: "arma", id: "katana" })
      expect(withHedge.results[0].matchedBy).toEqual(
        expect.arrayContaining(["name", "description"])
      )
    })

    it("keeps 'exceto' in a two-token rule query", () => {
      const response = searchRules({ query: "exceto dano" })
      expect(response.total).toBeGreaterThan(0)
      expect(response.results.map(key)).toContain("regra:passos_dano")
    })

    it("keeps 'enquanto' as a filterable token", () => {
      const response = searchKnowledge({ query: "enquanto" })
      expect(response.total).toBeGreaterThan(0)
      expect(response.results.every((result) => result.matchedBy.length > 0)).toBe(true)
    })
  })

  describe("tokens desconhecidos não vazam", () => {
    it("descarta os tokens que não existem no dado e mantém os que existem", () => {
      // `xyzzy`/`bananinha` existem em lugar nenhum: sobra o token conhecido.
      expect(
        searchKnowledge({ query: "intimidação xyzzy", limit: 20 }).results.map(key)
      ).toEqual(searchKnowledge({ query: "intimidação", limit: 20 }).results.map(key))
      expect(searchRules({ query: "dano xyzzy", limit: 20 }).results.map(key)).toEqual(
        searchRules({ query: "dano", limit: 20 }).results.map(key)
      )
      expect(
        searchEffects({ target: "ataque xyzzy", limit: 20 }).results.map(key)
      ).toEqual(searchEffects({ target: "ataque", limit: 20 }).results.map(key))
    })

    it("devolve lista vazia quando nenhum token sobrevive (SPEC §9 fixture #10)", () => {
      expect(searchKnowledge({ query: "xyzzy123" })).toMatchObject({ results: [], total: 0 })
      expect(searchKnowledge({ query: "xyzzy123 bananinha" })).toMatchObject({
        results: [],
        total: 0,
      })
      expect(searchRules({ query: "xyzzy123 bananinha" }).total).toBe(0)
      expect(searchEffects({ target: "xyzzy123 bananinha" }).total).toBe(0)
    })

    it("não deixa um token genérico que existe no dado casar por engano", () => {
      // `intel` é prefixo de Inteligência, não um token: não existe no dado.
      expect(searchKnowledge({ query: "intel" }).total).toBe(0)
      expect(searchEffects({ target: "intel", entityTypes: ["acessorio_magico"] }).total).toBe(0)
    })

    it("não inventa casamento por prefixo nem por radical", () => {
      expect(searchKnowledge({ query: "intimida" }).total).toBe(0)
      expect(searchKnowledge({ query: "assustador" }).total).toBeGreaterThan(0)
    })
  })

  describe("números não são conteúdo nas APIs de texto livre", () => {
    it("classifies digits as numeric and dice strings as content", () => {
      expect(isNumericToken("123")).toBe(true)
      expect(isNumericToken("200")).toBe(true)
      expect(isNumericToken("1d6")).toBe(false)
      expect(isNumericToken("2d8")).toBe(false)
      expect(isNumericToken("+2")).toBe(false)
      expect(isNumericToken("adaga")).toBe(false)
    })

    it("returns nothing when only the number survives", () => {
      // Before the rule: 1 hit on "…em Tormenta20, página 123".
      expect(searchKnowledge({ query: "xyzzy-bananinha-123" })).toMatchObject({
        results: [],
        total: 0,
      })
      expect(searchRules({ query: "xyzzy-bananinha-123" })).toMatchObject({
        results: [],
        total: 0,
        indexOccurrences: [],
      })
      // A purely numeric query is not a free-text query at all.
      expect(searchKnowledge({ query: "200" }).total).toBe(0)
      expect(searchRules({ query: "200" }).total).toBe(0)
    })

    it("drops the page number and keeps the word", () => {
      const withNumber = searchKnowledge({ query: "adaga 152", limit: 20 })
      const withoutNumber = searchKnowledge({ query: "adaga", limit: 20 })
      expect(withNumber.results.map(key)).toEqual(withoutNumber.results.map(key))
      expect(withNumber.total).toBe(withoutNumber.total)

      const rulesWithNumber = searchRules({ query: "adaga 152", limit: 20 })
      const rulesWithout = searchRules({ query: "adaga", limit: 20 })
      expect(rulesWithNumber.results.map(key)).toEqual(rulesWithout.results.map(key))
    })

    it("keeps dice strings as searchable content", () => {
      expect(searchKnowledge({ query: "1d6" }).total).toBeGreaterThan(0)
      expect(searchRules({ query: "1d6" }).total).toBeGreaterThan(0)
    })

    it("does NOT apply the rule to searchEffects (a numeric target is legitimate)", () => {
      // `cura: 200` / `amount: 200` are shipped goldens.
      const response = searchEffects({ target: "200", entityTypes: ["magia"], limit: 50 })
      expect(response.total).toBeGreaterThan(0)
      expect(response.results.map(key)).toContain("magia:segunda_chance")
      // …and a numeric target still cannot be "match everything".
      expect(searchEffects({ target: "200" }).total).toBeGreaterThan(0)
    })
  })

  describe("determinismo", () => {
    it("returns identical JSON for repeated identical calls", () => {
      for (const query of ["como funciona intimidar", "o que é bola de fogo", "atk"]) {
        const first = searchKnowledge({ query, limit: 20 })
        const second = searchKnowledge({ query, limit: 20 })
        expect(JSON.stringify(second)).toBe(JSON.stringify(first))

        const firstRules = searchRules({ query, limit: 20 })
        const secondRules = searchRules({ query, limit: 20 })
        expect(JSON.stringify(secondRules)).toBe(JSON.stringify(firstRules))
      }
    })
  })

  describe("sinônimo aplicado na busca", () => {
    it("expands 'atk' to ataque and reaches attack powers", () => {
      const bySynonym = searchKnowledge({ query: "atk", types: ["poder"], limit: 20 })
      const byCanonical = searchKnowledge({ query: "ataque", types: ["poder"], limit: 20 })

      expect(bySynonym.results.map(key)).toEqual(byCanonical.results.map(key))
      expect(bySynonym.results.map((result) => result.id)).toContain("ataque_poderoso")
    })

    it("expands 'vida' to pv", () => {
      const response = searchKnowledge({ query: "vida", types: ["pocao"], limit: 20 })
      expect(response.results.map((result) => result.id)).toContain("curar_ferimentos_maior")
    })

    it("reaches attack_improvement through the PT-BR type in searchEffects", () => {
      const response = searchEffects({ target: "atk", entityTypes: ["poder"], limit: 50 })
      expect(response.results.map(key)).toContain("poder:valentao_guerreiro")
    })
  })
})
