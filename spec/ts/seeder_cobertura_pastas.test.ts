import { describe, it, expect } from "vitest"
import Database from "better-sqlite3"
import { readdirSync, readFileSync, statSync } from "fs"
import { dirname, join, relative } from "path"
import { fileURLToPath } from "url"

/**
 * Trava da Etapa A: toda pasta de `src/json` precisa chegar ao banco.
 *
 * O teste não consulta a lista de pastas dos seeders (ela está espalhada pelo
 * código). Ele olha o resultado: cada JSON com `id` tem de virar uma linha em
 * alguma tabela com coluna `id`. Uma pasta nova do upstream que nenhum seeder lê,
 * ou uma subpasta debaixo de um seeder que só lê o primeiro nível, aparece aqui.
 *
 * Roda sobre o banco gerado (`npm run seed`), como o resto da suíte.
 */

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, "../../src/json")
const DB_PATH = process.env.TORMENTA20_DB_PATH ?? join(__dirname, "../../db/tormenta20.sqlite3")

/** Pastas que um seeder lê por conta própria, sem a convenção de um `id` por arquivo. */
const PASTAS_FORA_DA_REGRA: Record<string, string> = {
  // Cada arquivo é uma lista de entradas do índice (o nome do arquivo é o livro_id);
  // `seedIndiceRemissivo` lê a pasta e há specs próprios para ela.
  indice_remissivo: "lista de entradas, sem id por arquivo",
  // Cada arquivo é a lista de revisões de um alvo (o nome do arquivo);
  // `seedRevisaoBonus` lê a pasta e há specs próprios para ela.
  revisao_bonus: "lista de revisões, sem id por arquivo",
}

/**
 * Pastas que hoje nenhum seeder lê. O destino delas não está decidido: ficam
 * listadas para o teste passar hoje e falhar com qualquer pasta nova.
 * Quando uma for tratada, tire-a daqui (o teste avisa se ela passar a ser lida).
 */
// Vazia: equipamentos/municoes era a última e virou a tabela municoes.
const PASTAS_NAO_LIDAS_A_DECIDIR: Record<string, string> = {}

/** Pasta → arquivos `.json` dela (só o primeiro nível). */
function pastasComJson(dir: string, out: Map<string, string[]> = new Map()): Map<string, string[]> {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) pastasComJson(full, out)
    else if (entry.endsWith(".json")) {
      const rel = relative(ROOT, dir)
      out.set(rel, [...(out.get(rel) ?? []), entry])
    }
  }
  return out
}

function idsNoBanco(): Set<string> {
  const db = new Database(DB_PATH, { readonly: true, fileMustExist: true })
  try {
    const ids = new Set<string>()
    const tabelas = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>
    for (const { name } of tabelas) {
      const colunas = db.prepare(`PRAGMA table_info(${name})`).all() as Array<{ name: string }>
      if (!colunas.some((c) => c.name === "id")) continue
      for (const row of db.prepare(`SELECT id FROM ${name}`).all() as Array<{ id: unknown }>) ids.add(String(row.id))
    }
    return ids
  } finally {
    db.close()
  }
}

/** Ids dos arquivos de uma pasta. Arquivos sem `id` (ou `id: ""`, os modelos `base.json`) não contam. */
function idsDaPasta(pasta: string, arquivos: string[]): Array<{ arquivo: string; id: string }> {
  return arquivos.flatMap((arquivo) => {
    const json = JSON.parse(readFileSync(join(ROOT, pasta, arquivo), "utf-8")) as unknown
    if (!json || typeof json !== "object" || Array.isArray(json)) return []
    const id = (json as Record<string, unknown>).id
    return typeof id === "string" && id !== "" ? [{ arquivo, id }] : []
  })
}

describe("cobertura de pastas pelos seeders", () => {
  const pastas = pastasComJson(ROOT)
  const ids = idsNoBanco()

  /** Pasta → arquivos cujo id não chegou ao banco. */
  const perdidos = new Map<string, string[]>()
  for (const [pasta, arquivos] of pastas) {
    if (pasta in PASTAS_FORA_DA_REGRA) continue
    const faltando = idsDaPasta(pasta, arquivos).filter(({ id }) => !ids.has(id)).map(({ arquivo }) => arquivo)
    if (faltando.length > 0) perdidos.set(pasta, faltando)
  }

  it("todo JSON com id de toda pasta vira linha no banco", () => {
    const inesperados = [...perdidos].filter(([pasta]) => !(pasta in PASTAS_NAO_LIDAS_A_DECIDIR))
    expect(Object.fromEntries(inesperados), "pastas (ou arquivos) que nenhum seeder leva ao banco").toEqual({})
  })

  it("as pastas não lidas a decidir continuam inteiras fora do banco", () => {
    // Se uma delas passou a ser lida (ou sumiu), a entrada aqui ficou velha: tire-a.
    for (const pasta of Object.keys(PASTAS_NAO_LIDAS_A_DECIDIR)) {
      expect(pastas.has(pasta), `${pasta} não existe mais em src/json`).toBe(true)
      expect(perdidos.get(pasta), `${pasta} passou a ser lida; tire-a de PASTAS_NAO_LIDAS_A_DECIDIR`)
        .toEqual(idsDaPasta(pasta, pastas.get(pasta)!).map(({ arquivo }) => arquivo))
    }
  })

  it("as pastas fora da regra existem", () => {
    for (const pasta of Object.keys(PASTAS_FORA_DA_REGRA)) expect(pastas.has(pasta), pasta).toBe(true)
  })
})
