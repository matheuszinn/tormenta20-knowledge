import { describe, it, expect, beforeAll, afterAll, vi } from "vitest"
import Database from "better-sqlite3"
import { chmodSync, existsSync, mkdtempSync, rmSync } from "fs"
import { join } from "path"
import { tmpdir } from "os"

/**
 * Regression test for the published artifact: the npm tarball ships only
 * `db/tormenta20.sqlite3` (`files` excludes `-wal`/`-shm`). A WAL-mode database
 * cannot be opened read-only without creating the `-shm` sidecar, which fails
 * when the package is unpacked into a read-only directory. The seeder must
 * therefore leave the file on disk in plain rollback-journal (`delete`) mode —
 * the same mode the Ruby seeder produces.
 *
 * The DB is built into a throwaway directory via `TORMENTA20_DB_PATH`, because
 * `seeder.ts` reads that env var at module load time (hence `vi.resetModules`
 * + dynamic import instead of a static import).
 */
describe("seeder — shipped DB journal mode", () => {
  let dir: string
  let dbPath: string
  let seeded = false

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "t20-journal-"))
    dbPath = join(dir, "tormenta20.sqlite3")

    const previousDbPath = process.env.TORMENTA20_DB_PATH
    process.env.TORMENTA20_DB_PATH = dbPath
    try {
      vi.resetModules()
      const { seed } = await import("../../src/ts/seeder.js")
      seed()
      seeded = true
    } finally {
      if (previousDbPath === undefined) delete process.env.TORMENTA20_DB_PATH
      else process.env.TORMENTA20_DB_PATH = previousDbPath
    }
  }, 120_000)

  afterAll(() => {
    // Restore permissions first: a failed assertion may leave the directory
    // chmod'ed to 0o555, which blocks the recursive cleanup.
    try {
      chmodSync(dir, 0o755)
    } catch {
      /* best effort */
    }
    rmSync(dir, { recursive: true, force: true })
  })

  it("leaves the database in rollback-journal (delete) mode", () => {
    expect(seeded).toBe(true)
    const db = new Database(dbPath, { readonly: true })
    try {
      expect(db.pragma("journal_mode", { simple: true })).toBe("delete")
    } finally {
      db.close()
    }
  })

  it("leaves no -wal/-shm sidecars next to the database", () => {
    expect(existsSync(`${dbPath}-wal`)).toBe(false)
    expect(existsSync(`${dbPath}-shm`)).toBe(false)
  })

  it("opens with { readonly: true }", () => {
    const db = new Database(dbPath, { readonly: true })
    try {
      expect(db.open).toBe(true)
      const rows = db.prepare("SELECT COUNT(*) AS n FROM racas").get() as { n: number }
      expect(rows.n).toBeGreaterThan(0)
    } finally {
      db.close()
    }
  })

  // GitHub Actions runs as a non-root user, so `chmod 555` reliably makes the
  // directory unwritable. Under root it is meaningless, hence the skip.
  const isRoot = typeof process.getuid === "function" && process.getuid() === 0
  it.skipIf(isRoot)("opens read-only from a read-only directory", () => {
    chmodSync(dir, 0o555)
    try {
      const db = new Database(dbPath, { readonly: true })
      try {
        expect(db.open).toBe(true)
        expect(db.pragma("journal_mode", { simple: true })).toBe("delete")
      } finally {
        db.close()
      }
    } finally {
      chmodSync(dir, 0o755)
    }
  })
})
