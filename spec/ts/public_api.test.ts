import { describe, it, expect } from "vitest"
import * as root from "../../src/ts/index.js"

/**
 * The npm package ships only `dist/` and the pre-built database — `src/json/`
 * and `db/schema.sql` are absent. `seed()` resolves both relative to its own
 * file, so exporting it from the public barrel would hand consumers a call that
 * always crashes. It stays reachable as `npm run seed` only.
 */
describe("public API barrel", () => {
  it("does not export seed", () => {
    expect("seed" in root).toBe(false)
    expect(Object.keys(root).filter((key) => /seed/i.test(key))).toEqual([])
  })

  it("still exports the models and the database handle", () => {
    expect(typeof root.Arma).toBe("function")
    expect(typeof root.Magia).toBe("function")
    expect(root.database).toBeDefined()
  })
})
