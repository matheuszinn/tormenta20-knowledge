import { describe, it, expect } from "vitest"
import Database from "better-sqlite3"
import { readdirSync, readFileSync, statSync } from "fs"
import { dirname, join, relative } from "path"
import { fileURLToPath } from "url"
import {
  ALIAS_PARA_TIPO,
  EFFECT_ENTITY_TYPES,
  REGISTRO,
  TABELA_PARA_TIPO,
  TABELAS_COM_EFEITO,
  TABELAS_SIMPLES,
  TIPOS_COM_TABELA,
} from "../../src/ts/registro.js"
import type { EntityType } from "../../src/ts/knowledge/types.js"
import { TABLE_TO_MODEL as SEARCH_MODELS } from "../../src/ts/knowledge/search.js"
import { TABLE_TO_MODEL as EFFECT_MODELS } from "../../src/ts/knowledge/effects.js"
import { normalize } from "../../src/ts/knowledge/index.js"

/**
 * O registro de tabelas (`src/schema/tabelas.json`) contra as outras fontes que
 * precisam concordar com ele: o `db/schema.sql`, as pastas de `src/json`, o
 * union `EntityType` e os mapas tabela → modelo que ficaram no código.
 */

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, "../..")
const JSON_DIR = join(ROOT, "src/json")

/** Tabelas do schema que são metadados e não entram no registro. */
const METADADOS = new Set(["indice_remissivo", "livros", "revisao_bonus"])

/**
 * Todo `EntityType` com tabela. O tipo do objeto faz o `tsc -p
 * tsconfig.check.json` (que roda no CI) falhar se o union em `types.ts` ganhar
 * ou perder um valor sem esta lista acompanhar; o teste então a compara com o
 * registro. `npc` é reservado e não tem tabela.
 */
const UNION_SEM_NPC: Record<Exclude<EntityType, "npc">, true> = {
  arma: true, armadura: true, escudo: true, municao: true, item: true, melhoria: true, encantamento: true,
  material_especial: true, pocao: true, acessorio_magico: true, magia: true, poder: true,
  classe: true, origem: true, raca: true, divindade: true, condicao: true, regra: true,
  pericia: true, tabela: true, criatura: true, distincao: true, classe_variante: true,
  complicacao: true, arma_magica_especifica: true, armadura_magica_especifica: true,
  esoterico_magico: true, item_liturgico: true, artefato: true, base_tipo: true, comodo: true,
  mobilia: true, construcao_dominio: true,
}

/** Tabela → colunas, a partir do `db/schema.sql` aplicado num banco em memória. */
function colunasDoSchema(): Map<string, Set<string>> {
  const db = new Database(":memory:")
  try {
    db.exec(readFileSync(join(ROOT, "db/schema.sql"), "utf-8"))
    const out = new Map<string, Set<string>>()
    const tabelas = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
      .all() as Array<{ name: string }>
    for (const { name } of tabelas) {
      const cols = db.prepare(`PRAGMA table_info(${name})`).all() as Array<{ name: string }>
      out.set(name, new Set(cols.map((c) => c.name)))
    }
    return out
  } finally {
    db.close()
  }
}

function temJson(dir: string, recursiva: boolean): boolean {
  return readdirSync(dir).some((entry) => {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) return recursiva && temJson(full, true)
    return entry.endsWith(".json")
  })
}

function subpastasComJson(dir: string): string[] {
  return readdirSync(dir)
    .map((entry) => join(dir, entry))
    .filter((full) => statSync(full).isDirectory() && temJson(full, true))
}

/** Pastas-folha de src/json que contêm .json, relativas a src/json. */
function pastasComJson(dir: string = JSON_DIR, out: string[] = []): string[] {
  let aqui = false
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) pastasComJson(full, out)
    else if (entry.endsWith(".json")) aqui = true
  }
  if (aqui) out.push(relative(JSON_DIR, dir))
  return out
}

describe("registro de tabelas", () => {
  describe("× db/schema.sql", () => {
    const schema = colunasDoSchema()

    it("toda tabela do registro existe no schema", () => {
      const faltando = REGISTRO.map((e) => e.tabela).filter((t) => !schema.has(t))
      expect(faltando).toEqual([])
    })

    it("toda tabela do schema, fora os metadados, está no registro", () => {
      const noRegistro = new Set(REGISTRO.map((e) => e.tabela))
      const fora = [...schema.keys()].filter((t) => !METADADOS.has(t) && !noRegistro.has(t))
      expect(fora).toEqual([])
    })

    it("toda coluna declarada (colunas e colunasDeEfeito) existe na tabela", () => {
      const faltando = REGISTRO.flatMap((e) =>
        [...Object.keys(e.colunas ?? {}), ...e.colunasDeEfeito]
          .filter((c) => !schema.get(e.tabela)?.has(c))
          .map((c) => `${e.tabela}.${c}`),
      )
      expect(faltando).toEqual([])
    })

    it("as tabelas simples declaram id e name", () => {
      for (const e of TABELAS_SIMPLES) expect(Object.keys(e.colunas!), e.tabela).toEqual(expect.arrayContaining(["id", "name"]))
    })
  })

  describe("× src/json", () => {
    it("toda pasta do registro existe e tem JSON", () => {
      for (const e of REGISTRO) expect(temJson(join(JSON_DIR, e.pasta), e.recursiva), e.pasta).toBe(true)
    })

    it("uma pasta não recursiva não esconde JSON em subpastas", () => {
      // O seeder lê só o primeiro nível; JSON numa subpasta sumiria do banco.
      const escondidos = REGISTRO.filter((e) => !e.recursiva).flatMap((e) =>
        subpastasComJson(join(JSON_DIR, e.pasta)).map((p) => relative(JSON_DIR, p)),
      )
      expect(escondidos).toEqual([])
    })

    it("toda pasta com JSON é de uma tabela do registro ou está listada como exceção", () => {
      // indice_remissivo, livros e revisao_bonus: metadados. equipamentos/municoes: nenhum
      // seeder lê ainda (PASTAS_NAO_LIDAS_A_DECIDIR em seeder_cobertura_pastas).
      const excecoes = new Set(["indice_remissivo", "livros", "revisao_bonus", "equipamentos/municoes"])
      const dono = (pasta: string): boolean =>
        REGISTRO.some((e) => pasta === e.pasta || (e.recursiva && pasta.startsWith(`${e.pasta}/`)))
      const orfas = pastasComJson().filter((p) => !excecoes.has(p) && !dono(p))
      expect(orfas).toEqual([])
    })

    it("as tabelas simples leem uma pasta não recursiva", () => {
      for (const e of TABELAS_SIMPLES) expect(e.recursiva, e.tabela).toBe(false)
    })
  })

  describe("× EntityType e listas derivadas", () => {
    it("tem um tipo por tabela, sem repetição", () => {
      expect(new Set(TIPOS_COM_TABELA).size).toBe(REGISTRO.length)
    })

    it("os tipos do registro são exatamente o union EntityType sem npc", () => {
      expect([...TIPOS_COM_TABELA].sort()).toEqual(Object.keys(UNION_SEM_NPC).sort())
    })

    it("TABELA_PARA_TIPO segue a ordem do registro", () => {
      expect(Object.keys(TABELA_PARA_TIPO)).toEqual(REGISTRO.map((e) => e.tabela))
    })

    it("os tipos com efeito são os das tabelas com colunasDeEfeito", () => {
      expect(EFFECT_ENTITY_TYPES).toEqual(TABELAS_COM_EFEITO.map((e) => e.tipo))
    })

    it("cada alias pertence a um só tipo e já está normalizado", () => {
      const vistos = new Map<string, string>()
      for (const e of REGISTRO) {
        for (const alias of e.aliases) {
          expect(vistos.get(alias), `alias ${alias} repetido`).toBeUndefined()
          vistos.set(alias, e.tipo)
          expect(normalize(alias), alias).toBe(alias)
        }
      }
      expect(Object.keys(ALIAS_PARA_TIPO).length).toBe(vistos.size)
    })
  })

  it("vai no pacote npm (o knowledge o lê em runtime)", () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf-8")) as { files: string[] }
    expect(pkg.files).toContain("src/schema/tabelas.json")
  })

  describe("× mapas tabela → modelo no código", () => {
    it("search.ts tem um modelo para cada tabela do registro, e só elas", () => {
      expect(Object.keys(SEARCH_MODELS).sort()).toEqual(REGISTRO.map((e) => e.tabela).sort())
    })

    it("effects.ts tem um modelo para cada tabela com efeito, e só elas", () => {
      expect(Object.keys(EFFECT_MODELS).sort()).toEqual(TABELAS_COM_EFEITO.map((e) => e.tabela).sort())
    })
  })
})
