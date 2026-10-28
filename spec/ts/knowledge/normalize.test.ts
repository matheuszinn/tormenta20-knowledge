import { describe, it, expect } from "vitest"
import {
  normalize,
  stripAccents,
  tokenize,
  toIdCandidate,
} from "../../../src/ts/knowledge/normalize.js"

describe("knowledge/normalize", () => {
  describe("stripAccents", () => {
    it("removes Portuguese diacritics while preserving case", () => {
      expect(stripAccents("Intimidação")).toBe("Intimidacao")
      expect(stripAccents("café")).toBe("cafe")
      expect(stripAccents("AÇÃO")).toBe("ACAO")
    })

    it("handles cedilla and tilde", () => {
      expect(stripAccents("coração")).toBe("coracao")
      expect(stripAccents("irmã")).toBe("irma")
    })

    it("returns an empty string for empty input", () => {
      expect(stripAccents("")).toBe("")
    })
  })

  describe("normalize", () => {
    it("lowercases, strips accents and collapses whitespace", () => {
      expect(normalize("  Intimidação!  ")).toBe("intimidacao")
      expect(normalize("Ação   e\tReação")).toBe("acao e reacao")
    })

    it("treats punctuation as a token separator", () => {
      expect(normalize("Bola-de-Fogo")).toBe("bola de fogo")
      expect(normalize("Adaga, espada; machado.")).toBe("adaga espada machado")
    })

    it("preserves the meaningful modifier sign +", () => {
      expect(normalize("Bônus de +2 em Intimidação")).toBe("bonus de +2 em intimidacao")
    })

    it("produces the same normalized string with and without accents", () => {
      expect(normalize("Intimidação")).toBe(normalize("Intimidacao"))
      expect(normalize("BÔNUS")).toBe(normalize("bonus"))
    })

    it("returns an empty string for empty, whitespace-only and punctuation-only input", () => {
      expect(normalize("")).toBe("")
      expect(normalize("   \t\n")).toBe("")
      expect(normalize("!!!...---")).toBe("")
    })

    it("keeps digits", () => {
      expect(normalize("1d8 + 2")).toBe("1d8 + 2")
    })
  })

  describe("tokenize", () => {
    it("splits normalized text into tokens", () => {
      expect(tokenize("Intimidação e Luta")).toEqual(["intimidacao", "e", "luta"])
    })

    it("returns an empty array when nothing survives normalization", () => {
      expect(tokenize("")).toEqual([])
      expect(tokenize("!!!")).toEqual([])
      expect(tokenize("   ")).toEqual([])
    })
  })

  describe("toIdCandidate", () => {
    it("converts a human query into a snake_case id candidate", () => {
      expect(toIdCandidate("Bola de Fogo")).toBe("bola_de_fogo")
      expect(toIdCandidate("Intimidação")).toBe("intimidacao")
      expect(toIdCandidate("  Adaga! ")).toBe("adaga")
      expect(toIdCandidate("Bônus +2")).toBe("bonus_2")
    })

    it("returns an empty string when nothing survives normalization", () => {
      expect(toIdCandidate("")).toBe("")
      expect(toIdCandidate("!!!")).toBe("")
    })
  })
})
