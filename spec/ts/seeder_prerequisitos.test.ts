import { describe, it, expect, beforeAll, afterAll } from "vitest"
import Database from "better-sqlite3"
import { readFileSync } from "fs"
import { dirname, join } from "path"
import { fileURLToPath } from "url"

const __dirname = dirname(fileURLToPath(import.meta.url))
const DB_PATH = process.env.TORMENTA20_DB_PATH ?? join(__dirname, "../../db/tormenta20.sqlite3")
const VOCABULARIO = join(__dirname, "../../src/schema/prerequisitos.json")

type Requisito = Record<string, unknown>

describe("vocabulário de pré-requisitos em poderes.prerequisites", () => {
  let db: Database.Database
  let porPoder: Map<string, Requisito[]>
  let todos: Requisito[]

  beforeAll(() => {
    db = new Database(DB_PATH, { readonly: true })
    const rows = db.prepare("SELECT id, prerequisites FROM poderes").all() as { id: string; prerequisites: string }[]
    porPoder = new Map(rows.map((r) => {
      const lista = JSON.parse(r.prerequisites) as unknown
      const objetos = Array.isArray(lista) ? lista.filter((i): i is Requisito => typeof i === "object" && i !== null) : []
      return [r.id, objetos]
    }))
    todos = [...porPoder.values()].flat()
  })

  afterAll(() => db.close())

  it("não deixa nenhum tipo listado em aliases", () => {
    const { aliases } = JSON.parse(readFileSync(VOCABULARIO, "utf-8")) as { aliases: Record<string, string> }
    const sobras = todos.map((r) => String(r.type)).filter((tipo) => Object.hasOwn(aliases, tipo))
    expect(sobras).toEqual([])
  })

  it("transforma a nota de nível de classe em class_lvl", () => {
    const requisitos = porPoder.get("acelerar_sacrario")
    expect(requisitos).toContainEqual({ type: "class_lvl", sub_type: "hard", class: "frade", value: 5 })
    expect(requisitos?.map((r) => r.type)).not.toContain("character_lvl")
  })

  it("não perde nenhum requisito de nível", () => {
    const niveis = todos.filter((r) => r.type === "character_lvl" || r.type === "class_lvl")
    // 381 character_lvl + 12 character_level + 1 lvl_de_personagem + 1 level
    expect(niveis).toHaveLength(395)
    expect(niveis.filter((r) => r.type === "class_lvl")).toHaveLength(9)
  })
})
