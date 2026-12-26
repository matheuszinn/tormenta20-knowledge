import Database from "better-sqlite3"
import { join, dirname, resolve } from "path"
import { fileURLToPath } from "url"
import { existsSync } from "fs"

const __dirname = dirname(fileURLToPath(import.meta.url))

export function findPackageRoot(): string {
  // Resolves correctly whether called from src/ts/ (dev/test) or dist/ (compiled).
  // Checks for the db/ directory (committed) rather than the sqlite file (gitignored).
  for (const rel of ["../../", "../"]) {
    const candidate = resolve(__dirname, rel)
    if (existsSync(join(candidate, "db"))) return candidate
  }
  throw new Error(`Cannot locate biblioteca-de-tanna-toh package root from: ${__dirname}`)
}

/**
 * Controls which SQLite database file is used.
 *
 * - `built_in` — ships inside the package (default)
 * - `path` — reads from `TORMENTA20_DB_PATH` env var
 *
 * The connection is always read-only. `create_on_build` (a read-write mode)
 * was removed in 2.0.0: the seeder (`npm run seed`) opens its own handle, and
 * nothing else writes. Asking for it throws {@link REMOVED_CREATE_ON_BUILD}.
 */
export type DbMode = "built_in" | "path"

/** Error message for the `create_on_build` mode, removed in 2.0.0. */
export const REMOVED_CREATE_ON_BUILD =
  'TORMENTA20_DB_MODE="create_on_build" foi removido no 2.0.0; use "built_in" (padrão) ou "path" ' +
  "com TORMENTA20_DB_PATH, e gere o banco com `npm run seed`"

/**
 * Manages the SQLite connection used by all models.
 *
 * Configured via environment variables:
 * - `TORMENTA20_DB_MODE`: `"built_in"` (default) or `"path"`
 * - `TORMENTA20_DB_PATH`: required when mode is `"path"`
 *
 * @example
 * ```ts
 * import { database } from "biblioteca-de-tanna-toh"
 * database.setup() // explicit init; models call this lazily
 * ```
 * @internal
 */
class Tormenta20Database {
  private _db: Database.Database | null = null

  get mode(): DbMode {
    const mode = process.env.TORMENTA20_DB_MODE
    if (mode === "create_on_build") throw new Error(REMOVED_CREATE_ON_BUILD)
    return (mode as DbMode | undefined) ?? "built_in"
  }

  get defaultDbPath(): string {
    return join(findPackageRoot(), "db", "tormenta20.sqlite3")
  }

  get dbPath(): string {
    if (this.mode === "path") {
      const p = process.env.TORMENTA20_DB_PATH
      if (!p) throw new Error("TORMENTA20_DB_PATH is not set")
      return p
    }
    return this.defaultDbPath
  }

  setup(): void {
    this._db = new Database(this.dbPath, { readonly: true })
    this._db.pragma("foreign_keys = ON")
  }

  ensureConnected(): void {
    if (!this._db || !this._db.open) this.setup()
  }

  get db(): Database.Database {
    this.ensureConnected()
    return this._db!
  }

  get connected(): boolean {
    return this._db !== null && this._db.open
  }

  disconnect(): void {
    this._db?.close()
    this._db = null
  }

  reset(): void {
    this.disconnect()
    this.setup()
  }
}

export const database = new Tormenta20Database()
