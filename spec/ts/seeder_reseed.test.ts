import { describe, it, expect, afterAll, vi } from "vitest"
import Database from "better-sqlite3"
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "fs"
import { join } from "path"
import { tmpdir } from "os"

/**
 * O seeder TS precisa apagar o banco antes de escrever, como `bin/build_db` faz
 * (`FileUtils.rm_f`). O schema usa `CREATE TABLE IF NOT EXISTS` e as inserções
 * são `INSERT OR REPLACE`: semeando por cima de um arquivo existente, toda linha
 * cujo id sumiu de `src/json/**` continua lá (foi assim que a renomeação dos ids
 * de poder deixou 31 linhas órfãs — 783 no lugar de 752).
 *
 * O teste constrói o banco num diretório temporário (via `TORMENTA20_DB_PATH`,
 * lido no carregamento do módulo — daí `vi.resetModules` + import dinâmico),
 * planta uma linha obsoleta e um `-wal` falso, e semeia de novo.
 */
describe("seeder — re-seed apaga o banco anterior", () => {
  const dir = mkdtempSync(join(tmpdir(), "t20-reseed-"))
  const dbPath = join(dir, "tormenta20.sqlite3")
  const previousDbPath = process.env.TORMENTA20_DB_PATH
  process.env.TORMENTA20_DB_PATH = dbPath

  afterAll(() => {
    if (previousDbPath === undefined) delete process.env.TORMENTA20_DB_PATH
    else process.env.TORMENTA20_DB_PATH = previousDbPath
    rmSync(dir, { recursive: true, force: true })
  })

  it("remove linhas obsoletas e mantém a contagem de um build limpo", async () => {
    vi.resetModules()
    const { seed } = await import("../../src/ts/seeder.js")

    seed()
    const fresh = (() => {
      const db = new Database(dbPath, { readonly: true })
      try {
        return {
          poderes: (db.prepare("SELECT COUNT(*) AS n FROM poderes").get() as { n: number }).n,
          racas: (db.prepare("SELECT COUNT(*) AS n FROM racas").get() as { n: number }).n,
        }
      } finally {
        db.close()
      }
    })()

    expect(fresh.poderes).toBeGreaterThan(0)
    expect(fresh.racas).toBeGreaterThan(0)

    // Uma linha que o JSON não tem mais (id renomeado, arquivo removido) e um
    // sidecar WAL de um build interrompido.
    const db = new Database(dbPath)
    try {
      db.prepare("INSERT OR REPLACE INTO poderes (id, name, type) VALUES (?, ?, ?)").run(
        "poder_obsoleto",
        "Poder Obsoleto",
        "poder_geral",
      )
      expect((db.prepare("SELECT COUNT(*) AS n FROM poderes").get() as { n: number }).n).toBe(
        fresh.poderes + 1,
      )
    } finally {
      db.close()
    }
    writeFileSync(`${dbPath}-wal`, "")

    seed()

    const after = new Database(dbPath, { readonly: true })
    try {
      const stale = after.prepare("SELECT id FROM poderes WHERE id = ?").get("poder_obsoleto")
      expect(stale).toBeUndefined()
      expect((after.prepare("SELECT COUNT(*) AS n FROM poderes").get() as { n: number }).n).toBe(
        fresh.poderes,
      )
      expect((after.prepare("SELECT COUNT(*) AS n FROM racas").get() as { n: number }).n).toBe(
        fresh.racas,
      )
    } finally {
      after.close()
    }

    expect(existsSync(`${dbPath}-wal`)).toBe(false)
    expect(existsSync(`${dbPath}-shm`)).toBe(false)
  }, 120_000)
})
