import { describe, it, expect } from "vitest"
import { copyFileSync, mkdtempSync, rmSync } from "fs"
import { tmpdir } from "os"
import { join } from "path"
import Database from "better-sqlite3"
import { database } from "../../../src/ts/database.js"
import { RevisaoBonus } from "../../../src/ts/models/revisao_bonus.js"
import { searchEffects, type CharacterProfile } from "../../../src/ts/knowledge/index.js"

const hynne: CharacterProfile = { raca: "hynne", classes: [{ id: "ladino", nivel: 5 }], nivel: 5 }

/** Todas as páginas de um alvo. */
function tudo(target: string, character?: CharacterProfile) {
  const results = []
  for (let offset = 0; ; offset += 50) {
    const page = searchEffects({ target, offset, limit: 50, character })
    results.push(...page.results)
    if (results.length >= page.total) return results
  }
}

describe("searchEffects — situacional, raça e atributo-chave", () => {
  const response = searchEffects({ target: "Enganação", limit: 50 })
  const todos = tudo("Enganação")
  const by = (id: string) => todos.find((r) => r.id === id)!

  it("informa o atributo-chave quando o alvo é perícia", () => {
    expect(response.keyAttribute).toEqual({ target: "carisma", name: "Carisma" })
  })

  it("não informa atributo-chave quando o alvo é atributo ou não há alvo", () => {
    expect(searchEffects({ target: "Carisma" })).not.toHaveProperty("keyAttribute")
    expect(searchEffects()).not.toHaveProperty("keyAttribute")
  })

  it("marca situacional e condição pela revisão; sem revisão é null", () => {
    expect(by("disfarce_ilusorio")).toMatchObject({ situational: true, condition: "para disfarce" })
    const revisados = new Set(RevisaoBonus.forAlvo("enganacao").map((r) => r.registroId))
    for (const r of todos.filter((r) => !revisados.has(r.id))) {
      expect(r.situational).toBeNull()
      expect(r).not.toHaveProperty("condition")
    }
  })

  it("sem alvo, situational é null", () => {
    for (const r of searchEffects({ limit: 50 }).results) expect(r.situational).toBeNull()
  })

  it("informa as raças que concedem uma habilidade racial, e só nelas", () => {
    expect(by("pequeno_e_rechonchudo").grantedBy).toEqual([{ raca: "hynne", forma: "fixa" }])
    expect(by("disfarce_ilusorio")).not.toHaveProperty("grantedBy")
  })

  it("sem character não anota elegibilidade", () => {
    for (const r of todos) {
      expect(r).not.toHaveProperty("eligibility")
      expect(r).not.toHaveProperty("unmetRequirements")
    }
  })
})

describe("searchEffects — character", () => {
  it("anota todo resultado", () => {
    const results = tudo("Enganação", hynne)
    for (const r of results) {
      expect(["cumpre", "nao_cumpre", "nao_classificado"]).toContain(r.eligibility)
      expect(Array.isArray(r.unmetRequirements)).toBe(true)
    }
    expect(results.find((r) => r.id === "pequeno_e_rechonchudo")!.eligibility).toBe("cumpre")
  })

  it("anota sem filtrar nem reordenar, também na segunda página", () => {
    const args = { target: "Enganação", offset: 50, limit: 50 }
    const sem = searchEffects(args)
    const com = searchEffects({ ...args, character: hynne })
    expect(sem.results.length).toBeGreaterThan(0)
    expect(com.total).toBe(sem.total)
    expect(com.results.map((r) => r.id)).toEqual(sem.results.map((r) => r.id))
  })

  it("recusa nivel menor que a soma das classes", () => {
    const character = { nivel: 6, classes: [{ id: "ladino", nivel: 1 }, { id: "guerreiro", nivel: 6 }] }
    expect(() => searchEffects({ character })).toThrow(RangeError)
    expect(() => searchEffects({ character })).toThrow(/^character\.nivel \(6\).*soma.*\(7\)/)
    expect(() => searchEffects({ character: { ...character, nivel: 7 } })).not.toThrow()
  })

  it("aceita classe variante", () => {
    expect(() => searchEffects({ character: { classes: [{ id: "duelista", nivel: 1 }] } })).not.toThrow()
  })

  it.each([
    [{ raca: "elfa" }, /raca.*"elfa".*"elfo".*searchEffects/],
    [{ divindade: "khalmy" }, /divindade.*"khalmyr"/],
    [{ classes: [{ id: "ladin", nivel: 1 }] }, /classes.*"ladino"/],
    [{ raca: "  " }, /raca não pode ser vazio/],
    [{ nivel: 0 }, /nivel.*1 e 20/],
    [{ nivel: 2.5 }, /nivel.*1 e 20/],
    [{ classes: [{ id: "ladino", nivel: 21 }] }, /nivel.*1 e 20/],
  ])("recusa %j", (character, mensagem) => {
    expect(() => searchEffects({ character })).toThrow(RangeError)
    expect(() => searchEffects({ character })).toThrow(mensagem)
  })
})

describe("searchEffects — a revisão vale por alvo", () => {
  it("o mesmo registro é fixo num alvo e situacional no outro", () => {
    const dir = mkdtempSync(join(tmpdir(), "revisao-"))
    const copia = join(dir, "copia.sqlite3")
    const anterior = { mode: process.env.TORMENTA20_DB_MODE, path: process.env.TORMENTA20_DB_PATH }
    try {
      copyFileSync(database.defaultDbPath, copia)
      const db = new Database(copia)
      const inserir = db.prepare(
        "INSERT OR REPLACE INTO revisao_bonus (alvo, tabela, registro_id, situacional, condicao) VALUES (?, 'poderes', 'pequeno_e_rechonchudo', ?, ?)"
      )
      inserir.run("enganacao", 0, null)
      inserir.run("atletismo", 1, "condição de teste")
      db.close()

      database.disconnect()
      process.env.TORMENTA20_DB_MODE = "path"
      process.env.TORMENTA20_DB_PATH = copia

      const achar = (target: string) => tudo(target).find((r) => r.id === "pequeno_e_rechonchudo")!
      expect(achar("Enganação").situational).toBe(false)
      expect(achar("Enganação")).not.toHaveProperty("condition")
      expect(achar("Atletismo")).toMatchObject({ situational: true, condition: "condição de teste" })
    } finally {
      database.disconnect()
      if (anterior.mode === undefined) delete process.env.TORMENTA20_DB_MODE
      else process.env.TORMENTA20_DB_MODE = anterior.mode
      if (anterior.path === undefined) delete process.env.TORMENTA20_DB_PATH
      else process.env.TORMENTA20_DB_PATH = anterior.path
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
