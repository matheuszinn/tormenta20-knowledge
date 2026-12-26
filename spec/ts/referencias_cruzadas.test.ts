import { describe, it, expect } from "vitest"
import Database from "better-sqlite3"
import { dirname, join } from "path"
import { fileURLToPath } from "url"

/**
 * Ids que uma tabela usa para apontar para outra têm de existir na outra.
 * Pega, por exemplo, uma sincronização com o upstream que troca `kobolds` por
 * `kobold` nas habilidades de raca e deixa os poderes sem raça.
 */

const __dirname = dirname(fileURLToPath(import.meta.url))
const DB_PATH = process.env.TORMENTA20_DB_PATH ?? join(__dirname, "../../db/tormenta20.sqlite3")

/** Valores de `race` que não são uma raça, e sim um grupo de raças. */
const GRUPOS_DE_RACA: Record<string, string> = {
  suraggel: "aggelus e sulfure; as heranças valem para os dois",
}

/**
 * Munições que uma arma cita e que ainda não têm arquivo em
 * src/json/equipamentos/municoes. Ao criar o arquivo, tire a entrada daqui.
 */
const MUNICOES_SEM_ARQUIVO: Record<string, string> = {
  acido: "sifao_caustico; a recarga de ácido ainda não tem arquivo",
  dardos: "zarabatana; a descrição da arma traz o pacote (20 dardos, T$ 2, 0,5 espaço)",
}

describe("referências cruzadas", () => {
  const db = new Database(DB_PATH, { readonly: true, fileMustExist: true })
  const ids = (sql: string): string[] => (db.prepare(sql).all() as Array<{ v: string }>).map((r) => r.v)

  it("a munição de toda arma existe em municoes", () => {
    const orfas = ids(
      "SELECT DISTINCT a.ammunition AS v FROM armas a " +
      "WHERE a.ammunition IS NOT NULL AND a.ammunition NOT IN (SELECT id FROM municoes)",
    )
    expect(orfas.filter((m) => !(m in MUNICOES_SEM_ARQUIVO))).toEqual([])
    const velhas = Object.keys(MUNICOES_SEM_ARQUIVO).filter((m) => !orfas.includes(m))
    expect(velhas, "munição que já tem arquivo (ou que nenhuma arma cita); tire-a de MUNICOES_SEM_ARQUIVO").toEqual([])
  })

  it("as armas compatíveis de toda munição existem em armas", () => {
    const orfas = ids(
      "SELECT m.id || ' → ' || j.value AS v FROM municoes m, json_each(m.armas_compativeis) j " +
      "WHERE j.value NOT IN (SELECT id FROM armas)",
    )
    expect(orfas).toEqual([])
  })

  it("toda habilidade de raça aponta para uma raça (ou um grupo conhecido)", () => {
    const racas = new Set(ids("SELECT id AS v FROM racas"))
    const orfas = ids(
      "SELECT DISTINCT json_extract(data, '$.race') AS v FROM poderes " +
      "WHERE type = 'habilidade_de_raca' AND json_extract(data, '$.race') IS NOT NULL",
    ).filter((race) => !racas.has(race) && !(race in GRUPOS_DE_RACA))
    expect(orfas).toEqual([])
  })
})
