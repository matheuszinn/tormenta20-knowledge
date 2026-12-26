import { describe, it, expect, beforeAll, afterAll } from "vitest"
import { spawnSync } from "child_process"
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "fs"
import { dirname, join } from "path"
import { tmpdir } from "os"
import { fileURLToPath } from "url"
import { RevisaoBonus } from "../../../src/ts/index.js"

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..")

describe("RevisaoBonus", () => {
  it("forAlvo devolve as revisões do alvo, com situacional booleano", () => {
    expect(RevisaoBonus.forAlvo("enganacao").map((r) => r.toH())).toContainEqual({
      alvo: "enganacao",
      tabela: "magias",
      registro_id: "disfarce_ilusorio",
      situacional: true,
      condicao: "para disfarce",
    })
  })

  it("forAlvo de um alvo sem revisão é vazio", () => {
    expect(RevisaoBonus.forAlvo("alvo_inexistente")).toEqual([])
  })
})

/**
 * Os dois seeders leem caminhos relativos a si mesmos, então o build que precisa
 * falhar roda sobre uma cópia do projeto com um arquivo de revisão inválido.
 */
describe("os seeders recusam uma revisão inválida", () => {
  // realpath: o `tmpdir` do macOS é um link, e o seeder TS compara o próprio caminho com `argv[1]`.
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "t20-revisao-")))
  const arquivo = join(dir, "src/json/revisao_bonus/enganacao.json")

  beforeAll(() => {
    for (const caminho of ["bin/build_db", "db/schema.sql", "db/seeds_helpers.rb", "package.json", "src/json", "src/schema", "src/ts"]) {
      mkdirSync(dirname(join(dir, caminho)), { recursive: true })
      cpSync(join(ROOT, caminho), join(dir, caminho), { recursive: true })
    }
    symlinkSync(join(ROOT, "node_modules"), join(dir, "node_modules"))
  }, 120_000)

  afterAll(() => rmSync(dir, { recursive: true, force: true }))

  const seeders: Array<[string, string, string[]]> = [
    ["TS", join(ROOT, "node_modules/.bin/tsx"), [join(dir, "src/ts/seeder.ts")]],
    ["Ruby", "bundle", ["exec", "ruby", join(dir, "bin/build_db")]],
  ]

  const invalidas: Array<[string, Record<string, unknown>, string]> = [
    [
      "situacional sem condicao",
      { tabela: "magias", registro_id: "disfarce_ilusorio", situacional: true },
      "sem `condicao`",
    ],
    [
      "registro que não existe na tabela",
      { tabela: "magias", registro_id: "magia_que_nao_existe", situacional: false },
      "magias não tem o registro magia_que_nao_existe",
    ],
  ]

  for (const [seeder, comando, args] of seeders) {
    for (const [caso, entrada, mensagem] of invalidas) {
      it(`seeder ${seeder}: ${caso}`, () => {
        writeFileSync(arquivo, JSON.stringify([entrada]))
        const build = spawnSync(comando, args, {
          cwd: ROOT,
          encoding: "utf-8",
          env: {
            ...process.env,
            LANG: "en_US.UTF-8",
            LC_ALL: "en_US.UTF-8",
            TORMENTA20_DB_PATH: join(dir, `${seeder}.sqlite3`),
          },
        })
        expect(build.status).not.toBe(0)
        expect(build.stderr).toContain(mensagem)
      }, 120_000)
    }
  }
})
