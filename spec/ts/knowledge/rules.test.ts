import { describe, it, expect } from "vitest"
import { searchRules } from "../../../src/ts/knowledge/rules.js"
import { Regra } from "../../../src/ts/models/regra.js"
import { Tabela } from "../../../src/ts/models/tabela.js"

const key = (result: { type: string; id: string }) => `${result.type}:${result.id}`

const occurrenceKey = (term: {
  bookId?: string
  page?: number
  term: string
  table?: string
  recordId?: string
}) =>
  [term.bookId ?? "", term.page ?? "", term.term, term.table ?? "", term.recordId ?? ""].join("|")

const sourcePages = (result: { sources: Array<{ page?: number }> }) =>
  result.sources
    .map((source) => source.page)
    .filter((page): page is number => typeof page === "number")

describe("knowledge/searchRules", () => {
  describe("input validation", () => {
    it("rejects empty and whitespace-only queries with RangeError", () => {
      expect(() => searchRules({ query: "" })).toThrow(RangeError)
      expect(() => searchRules({ query: "   " })).toThrow(RangeError)
      expect(() => searchRules({ query: "\n\t" })).toThrow(RangeError)
    })

    it("names searchRules in the validation error", () => {
      expect(() => searchRules({ query: " " })).toThrow(/searchRules/)
    })

    it("rejects negative, fractional and non-finite limits with RangeError", () => {
      expect(() => searchRules({ query: "dano", limit: -1 })).toThrow(RangeError)
      expect(() => searchRules({ query: "dano", limit: 1.5 })).toThrow(RangeError)
      expect(() => searchRules({ query: "dano", limit: Number.NaN })).toThrow(RangeError)
      expect(() => searchRules({ query: "dano", limit: Number.POSITIVE_INFINITY })).toThrow(
        RangeError
      )
    })

    it("defaults limit to 10", () => {
      const response = searchRules({ query: "dano" })
      expect(response.results).toHaveLength(10)
      expect(response.total).toBeGreaterThan(10)
    })

    it("caps an oversized limit at 50 instead of failing", () => {
      const capped = searchRules({ query: "dano", limit: 999 })
      const full = searchRules({ query: "dano", limit: 50 })
      expect(capped.results.length).toBeLessThanOrEqual(50)
      expect(capped.results.map((result) => result.id)).toEqual(
        full.results.map((result) => result.id)
      )
      expect(capped.indexOccurrences.length).toBeLessThanOrEqual(50)
      expect(capped.indexOccurrencesTruncated).toBe(false)
    })

    it("returns an empty result for a punctuation-only query without throwing", () => {
      const response = searchRules({ query: "!!!" })
      expect(response.results).toEqual([])
      expect(response.total).toBe(0)
      expect(response.indexOccurrences).toEqual([])
      expect(response.indexOccurrencesTruncated).toBe(false)
      expect(response.query).toBe("!!!")
    })
  })

  describe("content matching", () => {
    it("finds a real regras record by its name", () => {
      const response = searchRules({ query: "Acerto Crítico" })
      const critico = response.results.find(
        (result) => result.type === "regra" && result.id === "critico"
      )

      expect(critico).toBeDefined()
      expect(critico?.name).toBe("Acerto Crítico")
      expect(critico?.matchKind).toBe("content")
      expect(critico?.matchedBy).toContain("name")
      expect(sourcePages(critico!)).toEqual([148])
      expect(critico?.sources[0]).toMatchObject({ bookId: "t20_eja", page: 148 })
    })

    it("finds a real tabelas record through its rows (effect channel)", () => {
      const response = searchRules({ query: "aposta" })
      const tabela = response.results.find(
        (result) => result.type === "tabela" && result.id === "jogatina_resultados"
      )

      expect(tabela).toBeDefined()
      expect(tabela?.name).toBe("Resultados de Jogatina")
      expect(tabela?.matchKind).toBe("content")
      expect(tabela?.matchedBy).toContain("effect")
      expect(Tabela.find("jogatina_resultados")).not.toBeNull()
    })

    it("finds the Intimidação skill rule (SPEC §9 fixture #4)", () => {
      const response = searchRules({ query: "intimidacao" })
      const pericia = response.results.find(
        (result) => result.type === "pericia" && result.id === "intimidacao"
      )

      expect(pericia).toBeDefined()
      expect(pericia?.name).toBe("Intimidação")
      expect(pericia?.matchKind).toBe("content")
      expect(sourcePages(pericia!)).toEqual([126])
      expect(pericia?.matchedBy).toEqual(
        expect.arrayContaining(["name", "description", "index"])
      )
    })

    it("ranks an exact name above a description/effect-only match", () => {
      const response = searchRules({ query: "manobras de combate", limit: 50 })
      const keys = response.results.map(key)

      expect(keys[0]).toBe("regra:manobras_de_combate")
      expect(keys).toContain("regra:habilidades_gerais_de_ameacas")
      expect(keys.indexOf("regra:manobras_de_combate")).toBeLessThan(
        keys.indexOf("regra:habilidades_gerais_de_ameacas")
      )
      expect(response.results[0].name).toBe("Manobras de Combate")
      expect(response.results[0].matchedBy).toContain("name")
      expect(
        response.results.find((result) => result.id === "habilidades_gerais_de_ameacas")?.matchedBy
      ).toContain("effect")
    })

    it("ranks an exact id match first (tier 0)", () => {
      const response = searchRules({ query: "tipos_dano" })
      expect(response.results[0]).toMatchObject({ type: "regra", id: "tipos_dano" })
      expect(response.results[0].matchedBy).toContain("structured")
    })

    it("ranks description (tier 4) above effect (tier 5)", () => {
      const response = searchRules({ query: "dano", limit: 50 })
      const keys = response.results.map(key)
      const descriptionOnly = response.results.find(
        (result) => result.id === "manobras_de_combate"
      )
      const effectOnly = response.results.find((result) => result.id === "acao_completa")

      expect(descriptionOnly?.matchedBy).toContain("description")
      expect(effectOnly?.matchedBy).toContain("effect")
      expect(effectOnly?.matchedBy).not.toContain("description")
      expect(keys.indexOf(key(descriptionOnly!))).toBeLessThan(keys.indexOf(key(effectOnly!)))
    })
  })

  describe("accent and case insensitivity", () => {
    it("returns the same ids in the same order with and without accents", () => {
      const plain = searchRules({ query: "acerto critico" })
      const accented = searchRules({ query: "Acerto Crítico" })
      const upper = searchRules({ query: "ACERTO CRÍTICO" })

      expect(plain.results.map(key)).toEqual(accented.results.map(key))
      expect(plain.results.map(key)).toEqual(upper.results.map(key))
      expect(plain.total).toBe(accented.total)
    })

    it("preserves the original glyphs in name and description", () => {
      const response = searchRules({ query: "acerto critico" })
      const critico = response.results.find((result) => result.id === "critico")

      expect(critico?.name).toBe("Acerto Crítico")
      expect(critico?.description).toContain("acerto crítico")
    })
  })

  describe("index matches", () => {
    it("merges matching associated index terms into the entity", () => {
      const response = searchRules({ query: "dano" })
      const tipos = response.results.find(
        (result) => result.type === "regra" && result.id === "tipos_dano"
      )

      expect(tipos).toBeDefined()
      expect(tipos?.indexTerms).toContainEqual(
        expect.objectContaining({
          term: "Tipos de Dano",
          page: 236,
          bookId: "t20_eja",
          bookName: "Tormenta 20 - Edição Jogo do Ano",
          bookAbbreviation: "T20 - EJA",
          formatted: "T20 - EJA, p. 236",
          table: "regras",
          recordId: "tipos_dano",
          entityType: "regra",
        })
      )
      expect(tipos?.matchedBy).toContain("index")
      expect(tipos?.matchKind).toBe("content")
    })

    it("reports every matching index occurrence, associated or not", () => {
      const response = searchRules({ query: "dano" })
      const occurrences = response.indexOccurrences

      expect(occurrences).toContainEqual(
        expect.objectContaining({
          term: "dano",
          page: 230,
          bookId: "t20_eja",
          formatted: "T20 - EJA, p. 230",
        })
      )
      const loose = occurrences.find((occurrence) => occurrence.term === "dano")
      expect(loose?.table).toBeUndefined()
      expect(loose?.recordId).toBeUndefined()
      expect(loose?.entityType).toBeUndefined()

      expect(occurrences).toContainEqual(
        expect.objectContaining({
          term: "Tipos de Dano",
          page: 236,
          table: "regras",
          recordId: "tipos_dano",
          entityType: "regra",
        })
      )

      // Superset invariant: every result `indexTerm` is an `indexOccurrence`.
      const occurrenceKeys = new Set(occurrences.map(occurrenceKey))
      for (const result of response.results) {
        for (const term of result.indexTerms) {
          expect(occurrenceKeys.has(occurrenceKey(term))).toBe(true)
        }
      }
    })

    it("keeps orphan occurrences when results are filtered out by types", () => {
      const response = searchRules({ query: "intimidacao", types: ["regra"] })
      expect(response.results.some((result) => result.type === "pericia")).toBe(false)
      expect(response.indexOccurrences.length).toBeGreaterThan(0)
      expect(
        response.indexOccurrences.every(
          (occurrence) => occurrence.table === "pericias" || occurrence.table === undefined
        )
      ).toBe(true)
      expect(
        response.indexOccurrences.some((occurrence) => occurrence.table === "pericias")
      ).toBe(true)
    })

    it("leaves indexTerms empty when the entity's index term did not match", () => {
      // `critico` matches "dano" through its data blob ("Dano dobrado"), but its
      // index term is "Acerto Crítico" — which does not contain "dano".
      const response = searchRules({ query: "dano", limit: 50 })
      const critico = response.results.find((result) => result.id === "critico")

      expect(critico?.matchedBy).toContain("effect")
      expect(critico?.indexTerms).toEqual([])
    })

    it("keeps an index-only occurrence distinct from a semantic confirmation", () => {
      // DATA LIMITATION (documented in docs/knowledge-query.md §14): every
      // associated index term in the seeded DB (regras, pericias, tabelas) is
      // identical to the record `name`, so an entity can never be index-only
      // today — its own name would match first. The reachable case is an
      // *unassociated* term: it appears in `indexOccurrences` and must NOT
      // fabricate an entity result (SPEC §6.3).
      const response = searchRules({ query: "acertos criticos" })
      const occurrence = response.indexOccurrences.find(
        (entry) => entry.term === "acertos críticos"
      )

      expect(occurrence).toMatchObject({ page: 230, bookId: "t20_eja" })
      expect(occurrence?.table).toBeUndefined()
      expect(response.results.every((result) => result.matchKind === "content")).toBe(true)
      expect(response.results.some((result) => result.matchKind === "index")).toBe(false)

      // Every hit says "acertos críticos" in its own data blob; none of them is
      // there because of the index term.
      expect(response.results.map(key)).toContain("regra:habilidades_gerais_de_ameacas")
      for (const result of response.results) expect(result.matchedBy).not.toContain("index")
    })

    it("uses the documented evidence format and preserves original spelling", () => {
      const response = searchRules({ query: "acerto critico" })
      const critico = response.results.find((result) => result.id === "critico")

      expect(critico?.evidence).toBeDefined()
      expect(critico?.evidence?.length).toBeLessThanOrEqual(5)
      expect(critico?.evidence).toContain("T20 - EJA, p. 148 — Acerto Crítico")
      expect(critico?.evidence).toContain('"Acerto Crítico"')
      for (const snippet of critico?.evidence ?? []) {
        expect(snippet.length).toBeLessThanOrEqual(200)
      }
    })

    it("can be disabled with includeIndex: false", () => {
      const withIndex = searchRules({ query: "dano" })
      const withoutIndex = searchRules({ query: "dano", includeIndex: false })

      expect(withoutIndex.indexOccurrences).toEqual([])
      expect(withoutIndex.indexOccurrencesTruncated).toBe(false)
      expect(withoutIndex.results.every((result) => result.indexTerms.length === 0)).toBe(true)
      expect(withoutIndex.results.every((result) => !result.matchedBy.includes("index"))).toBe(true)
      expect(withoutIndex.total).toBe(withIndex.total)
    })
  })

  describe("types filter", () => {
    it("restricts results to the requested entity types", () => {
      const pericias = searchRules({ query: "intimidacao", types: ["pericia"] })
      expect(pericias.results.length).toBeGreaterThan(0)
      expect(pericias.results.every((result) => result.type === "pericia")).toBe(true)

      const regras = searchRules({ query: "intimidacao", types: ["regra"] })
      expect(regras.results.every((result) => result.type === "regra")).toBe(true)
    })

    it("supports the tabela type", () => {
      const response = searchRules({ query: "aposta", types: ["tabela"] })
      expect(response.results.map(key)).toContain("tabela:jogatina_resultados")
      expect(response.results.every((result) => result.type === "tabela")).toBe(true)
    })
  })

  describe("book filter", () => {
    it("keeps entities indexed in the requested book", () => {
      const response = searchRules({ query: "dano", bookIds: ["t20_eja"] })
      const tipos = response.results.find((result) => result.id === "tipos_dano")

      expect(tipos).toBeDefined()
      expect(tipos?.sources.some((source) => source.bookId === "t20_eja")).toBe(true)
      expect(tipos?.indexTerms.every((term) => term.bookId === "t20_eja")).toBe(true)
      expect(response.indexOccurrences.every((term) => term.bookId === "t20_eja")).toBe(true)
    })

    it("excludes entities without a source in the requested book", () => {
      const response = searchRules({ query: "passos de dano", bookIds: ["ameacas_de_arton"] })
      // Token matching still finds other rules through `passos`/`dano`; the rule
      // that has no source in the requested book must never appear.
      expect(response.results.map((result) => result.id)).not.toContain("passos_dano")
      expect(
        response.results.every((result) =>
          result.sources.some((source) => source.bookId === "ameacas_de_arton")
        )
      ).toBe(true)
    })

    it("filters index occurrences and terms by book", () => {
      const response = searchRules({ query: "dano", bookIds: ["ameacas_de_arton"] })

      expect(response.indexOccurrences).toEqual([])
      expect(response.results.length).toBeGreaterThan(0)
      expect(response.results.every((result) => result.indexTerms.length === 0)).toBe(true)
      expect(
        response.results.every((result) =>
          result.sources.some((source) => source.bookId === "ameacas_de_arton")
        )
      ).toBe(true)
    })
  })

  describe("multi-page / multi-source", () => {
    it("reports the rule's term on several pages and keeps sources per book", () => {
      // DATA LIMITATION: no `regras`/`pericias`/`tabelas` record has more than
      // one `indice_remissivo` row in the seeded DB (every associated term maps
      // 1:1 to a page), so `sources.length > 1` is unreachable for these
      // tables. Per the Etapa 3 brief we fall back to a rule whose term appears
      // on more than one page: `tipos_dano` ("dano") is indexed at pages 143,
      // 149, 229, 230 and 236. Its own `sources` stays on p. 236.
      const response = searchRules({ query: "dano", limit: 50 })
      const pages = [...new Set(response.indexOccurrences.map((term) => term.page))]
      expect(pages.length).toBeGreaterThan(1)
      expect(pages).toEqual([...pages].sort((a, b) => a - b))

      const tipos = response.results.find((result) => result.id === "tipos_dano")
      expect(tipos?.sources.length).toBe(1)
      expect(sourcePages(tipos!)).toEqual([236])
      expect(tipos?.sources[0]).toMatchObject({
        bookId: "t20_eja",
        page: 236,
        formatted: "T20 - EJA, p. 236",
      })
    })

    it("keeps every source of a pericia (single source in the seeded DB)", () => {
      const response = searchRules({ query: "sobrevivencia", types: ["pericia"] })
      const pericia = response.results.find((result) => result.id === "sobrevivencia")

      expect(pericia).toBeDefined()
      expect(sourcePages(pericia!)).toEqual([129])
    })
  })

  describe("determinism", () => {
    it("returns identical JSON for repeated calls", () => {
      const first = searchRules({ query: "dano", limit: 50 })
      const second = searchRules({ query: "dano", limit: 50 })
      expect(JSON.stringify(second)).toBe(JSON.stringify(first))
    })
  })

  describe("SQL injection", () => {
    it("does not execute injected SQL and keeps the regras table intact", () => {
      const before = Regra.all().length
      expect(before).toBeGreaterThan(0)

      const query = "'; DROP TABLE regras; --"
      let response: ReturnType<typeof searchRules> | undefined
      expect(() => {
        response = searchRules({ query })
      }).not.toThrow()

      // Token matching means the words in the payload are ordinary tokens; the
      // security property is that nothing was executed.
      expect(response?.query).toBe(query)
      expect(Regra.all().length).toBe(before)
      expect(searchRules({ query: "Acerto Crítico" }).results.length).toBeGreaterThan(0)
    })
  })

  describe("deduplication", () => {
    it("never repeats a (type, id) pair", () => {
      const response = searchRules({ query: "dano", limit: 50 })
      const keys = response.results.map(key)
      expect(new Set(keys).size).toBe(keys.length)
    })

    it("never repeats an index occurrence key", () => {
      const response = searchRules({ query: "dano", limit: 50 })
      const keys = response.indexOccurrences.map(occurrenceKey)
      expect(new Set(keys).size).toBe(keys.length)
    })
  })

  describe("public result contract", () => {
    it("keeps matchKind === 'index' ⇔ matchedBy deep-equals ['index']", () => {
      const response = searchRules({ query: "dano", limit: 50 })
      expect(response.results.length).toBeGreaterThan(0)
      for (const result of response.results) {
        const indexOnly = result.matchKind === "index"
        expect(indexOnly).toBe(result.matchedBy.length === 1 && result.matchedBy[0] === "index")
      }
    })

    it("exposes matchKind and indexTerms but no lossy bare pages field", () => {
      const response = searchRules({ query: "dano", limit: 50 })
      expect(response.results.length).toBeGreaterThan(0)
      for (const result of response.results) {
        expect(["content", "index"]).toContain(result.matchKind)
        expect(Array.isArray(result.indexTerms)).toBe(true)
        expect("pages" in result).toBe(false)
        expect(result.matchedBy.length).toBeGreaterThan(0)
        if (result.evidence !== undefined) {
          expect(result.evidence.length).toBeLessThanOrEqual(5)
          expect(result.evidence.length).toBeGreaterThan(0)
        }
      }
    })

    it("does not invent a score", () => {
      const response = searchRules({ query: "dano" })
      expect(response.results.every((result) => result.score === undefined)).toBe(true)
    })
  })
})
