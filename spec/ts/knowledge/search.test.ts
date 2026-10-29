import { describe, it, expect } from "vitest"
import {
  searchKnowledge,
  getEntity,
  DEFAULT_LIMIT,
  MAX_LIMIT,
} from "../../../src/ts/knowledge/search.js"
import { Arma } from "../../../src/ts/models/arma.js"

describe("knowledge/search", () => {
  describe("input validation", () => {
    it("rejects empty and whitespace-only queries with RangeError", () => {
      expect(() => searchKnowledge({ query: "" })).toThrow(RangeError)
      expect(() => searchKnowledge({ query: "   " })).toThrow(RangeError)
      expect(() => searchKnowledge({ query: "\n\t" })).toThrow(RangeError)
    })

    it("rejects negative, fractional and non-finite limits with RangeError", () => {
      expect(() => searchKnowledge({ query: "adaga", limit: -1 })).toThrow(RangeError)
      expect(() => searchKnowledge({ query: "adaga", limit: 1.5 })).toThrow(RangeError)
      expect(() => searchKnowledge({ query: "adaga", limit: Number.NaN })).toThrow(RangeError)
      expect(() => searchKnowledge({ query: "adaga", limit: Number.POSITIVE_INFINITY })).toThrow(
        RangeError
      )
    })

    it("defaults limit to 10", () => {
      const response = searchKnowledge({ query: "dano" })
      expect(response.results).toHaveLength(DEFAULT_LIMIT)
      expect(response.total).toBeGreaterThan(DEFAULT_LIMIT)
    })

    it("caps an oversized limit at 50 instead of failing", () => {
      const response = searchKnowledge({ query: "dano", limit: 1000 })
      expect(response.results).toHaveLength(MAX_LIMIT)
      expect(response.results.length).toBeLessThanOrEqual(50)
      expect(response.total).toBeGreaterThan(MAX_LIMIT)
    })

    it("returns an empty result for a punctuation-only query without throwing", () => {
      const response = searchKnowledge({ query: "!!!" })
      expect(response.results).toEqual([])
      expect(response.total).toBe(0)
    })

    it("rejects an empty id in getEntity", () => {
      expect(() => getEntity({ id: "   " })).toThrow(RangeError)
    })
  })

  describe("SQL injection", () => {
    it("does not execute injected SQL and keeps the armas table intact", () => {
      const dimension = Arma.count()
      expect(dimension).toBeGreaterThan(0)

      const query = "'; DROP TABLE armas; --"
      let response: ReturnType<typeof searchKnowledge> | undefined
      expect(() => {
        response = searchKnowledge({ query })
      }).not.toThrow()

      // Token matching means `armas` is a real content token, so the injected
      // text can legitimately match entities. The security property asserted
      // here is that nothing was executed and no row was returned as a result.
      expect(response?.query).toBe(query)
      expect(response?.results.some((result) => result.id.includes(";"))).toBe(false)
      expect(Arma.count()).toBe(dimension)
    })
  })

  describe("empty results", () => {
    it("returns null from getEntity for a nonexistent id", () => {
      expect(getEntity({ id: "xyzzy123", type: "arma" })).toBeNull()
    })

    it("returns an empty result list for a nonexistent query", () => {
      const response = searchKnowledge({ query: "xyzzy123" })
      expect(response.results).toEqual([])
      expect(response.total).toBe(0)
      expect(response.query).toBe("xyzzy123")
    })
  })

  describe("accent-insensitive matching", () => {
    it("returns the same entities for 'Intimidação' and 'intimidacao'", () => {
      const accented = searchKnowledge({ query: "Intimidação" })
      const plain = searchKnowledge({ query: "intimidacao" })

      const key = (result: { type: string; id: string }) => `${result.type}:${result.id}`
      expect(plain.results.map(key)).toEqual(accented.results.map(key))
      expect(plain.total).toBe(accented.total)
    })

    it("keeps the original glyphs in SearchResult.name and description", () => {
      const response = searchKnowledge({ query: "intimidacao" })
      const pericia = response.results.find(
        (result) => result.type === "pericia" && result.id === "intimidacao"
      )

      expect(pericia).toBeDefined()
      expect(pericia?.name).toBe("Intimidação")
      expect(pericia?.description).toContain("Intimidação")
      expect(pericia?.matchedBy).toEqual(expect.arrayContaining(["name", "description", "index"]))
    })

    it("reports the description channel when only the description matches", () => {
      const response = searchKnowledge({ query: "intimidacao", types: ["item"] })
      const bandana = response.results.find((result) => result.id === "bandana")

      expect(bandana).toBeDefined()
      expect(bandana?.name).toBe("Bandana")
      expect(bandana?.description).toContain("Intimidação")
      expect(bandana?.matchedBy).toContain("description")
    })
  })

  describe("deduplication", () => {
    it("returns exactly one adaga armas row for 'adaga'", () => {
      const onlyArmas = searchKnowledge({ query: "adaga", types: ["arma"] })
      const adagas = onlyArmas.results.filter((result) => result.id === "adaga")
      expect(adagas).toHaveLength(1)
      expect(adagas[0]).toMatchObject({ id: "adaga", type: "arma", name: "Adaga" })

      const allTypes = searchKnowledge({ query: "adaga" })
      expect(allTypes.results.filter((result) => result.id === "adaga")).toHaveLength(1)
      expect(allTypes.results.filter((result) => result.type === "arma" && result.id === "adaga")).toHaveLength(1)
    })

    it("never repeats a (type, id) pair", () => {
      const response = searchKnowledge({ query: "intimidacao", limit: 50 })
      const keys = response.results.map((result) => `${result.type}:${result.id}`)
      expect(new Set(keys).size).toBe(keys.length)
    })
  })

  describe("type filter", () => {
    it("restricts results to the requested types", () => {
      const response = searchKnowledge({ query: "adaga", types: ["magia"] })
      expect(response.results.length).toBeGreaterThan(0)
      expect(response.results.every((result) => result.type === "magia")).toBe(true)
      expect(response.results.map((result) => result.id)).toContain("adaga_mental")
    })

    it("returns no results for reserved types without tables", () => {
      expect(searchKnowledge({ query: "adaga", types: ["criatura"] }).results).toEqual([])
      expect(searchKnowledge({ query: "adaga", types: ["npc"] }).results).toEqual([])
    })
  })

  describe("book filter", () => {
    it("keeps entities indexed in the requested book", () => {
      const response = searchKnowledge({
        query: "cota_de_malha",
        types: ["armadura"],
        bookIds: ["t20_eja"],
      })
      expect(response.results.map((result) => result.id)).toContain("cota_de_malha")
      expect(response.results[0].sources.some((source) => source.bookId === "t20_eja")).toBe(true)
    })

    it("excludes entities that have no source in the requested book", () => {
      const response = searchKnowledge({
        query: "cota_de_malha",
        types: ["armadura"],
        bookIds: ["ameacas_de_arton"],
      })
      // Token matching still finds other armours through `cota`/`malha`, but the
      // entity that is not indexed in the requested book must never appear.
      expect(response.results.map((result) => result.id)).not.toContain("cota_de_malha")
      expect(
        response.results.every((result) =>
          result.sources.some((source) => source.bookId === "ameacas_de_arton")
        )
      ).toBe(true)
    })

    it("keeps every source when a multi-source entity passes the filter", () => {
      const response = searchKnowledge({
        query: "espinhosa",
        types: ["melhoria"],
        bookIds: ["ameacas_de_arton"],
      })
      const espinhosa = response.results.find((result) => result.id === "espinhosa")

      expect(espinhosa).toBeDefined()
      expect(espinhosa?.sources.map((source) => source.bookId)).toEqual([
        "ameacas_de_arton",
        "t20_eja",
      ])
      expect(espinhosa?.sources.map((source) => source.page)).toEqual([401, 171])
    })
  })

  describe("getEntity", () => {
    it("is deterministic across repeated calls", () => {
      const first = getEntity({ id: "adaga", type: "arma" })
      const second = getEntity({ id: "adaga", type: "arma" })

      expect(first).not.toBeNull()
      expect(second).toEqual(first)
      expect(first?.id).toBe("adaga")
      expect(first?.name).toBe("Adaga")
      expect(first?.sources[0].page).toBe(152)
      expect(first?.matchedBy).toEqual([])
    })

    it("finds an entity without an explicit type", () => {
      expect(getEntity({ id: "adaga" })).toMatchObject({ id: "adaga", type: "arma" })
    })

    it("resolves a slugified human id", () => {
      expect(getEntity({ id: "Bola de Fogo", type: "magia" })).toMatchObject({
        id: "bola_de_fogo",
        type: "magia",
      })
    })

    it("scopes the tabular collision by type (bola_de_fogo: magia p188 vs pocao p347)", () => {
      const magia = getEntity({ id: "bola_de_fogo", type: "magia" })
      const pocao = getEntity({ id: "bola_de_fogo", type: "pocao" })

      expect(magia?.sources.map((source) => source.page)).toEqual([188])
      expect(pocao?.sources.map((source) => source.page)).toEqual([347])
    })
  })

  describe("remissive index", () => {
    it("surfaces Allihanna with its page and the index channel", () => {
      const response = searchKnowledge({ query: "allihanna" })
      const allihanna = response.results.find(
        (result) => result.type === "divindade" && result.id === "allihanna"
      )

      expect(allihanna).toBeDefined()
      expect(allihanna?.name).toBe("Allihanna")
      expect(allihanna?.sources.map((source) => source.page)).toContain(103)
      expect(allihanna?.matchedBy).toContain("index")
      expect(allihanna?.matchedBy).toContain("name")
    })

    it("can be disabled with includeIndex: false", () => {
      const withIndex = searchKnowledge({ query: "allihanna" })
      const withoutIndex = searchKnowledge({ query: "allihanna", includeIndex: false })

      expect(withoutIndex.total).toBeLessThanOrEqual(withIndex.total)
      expect(
        withoutIndex.results
          .find((result) => result.type === "divindade" && result.id === "allihanna")
          ?.matchedBy
      ).not.toContain("index")
    })
  })

  describe("public result contract", () => {
    it("never fabricates score or evidence in Etapa 2", () => {
      const response = searchKnowledge({ query: "intimidacao" })
      expect(response.results.length).toBeGreaterThan(0)
      for (const result of response.results) {
        expect(result.score).toBeUndefined()
        expect(result.evidence).toBeUndefined()
      }
    })

    it("preserves every source from bookReferences()", () => {
      const response = searchKnowledge({ query: "espinhosa", types: ["melhoria"] })
      const espinhosa = response.results.find((result) => result.id === "espinhosa")

      expect(espinhosa).toBeDefined()
      expect(espinhosa?.sources.map((source) => source.page)).toEqual([401, 171])
    })
  })
})
