import { describe, it, expect } from "vitest"
import Database from "better-sqlite3"
import { readdirSync, readFileSync, statSync } from "fs"
import { dirname, join, relative } from "path"
import { fileURLToPath } from "url"
import { REGISTRO } from "../../src/ts/registro.js"

/**
 * Trava da Etapa A: nenhuma chave de JSON some em silêncio no seed.
 *
 * Para cada pasta lida por um seeder, toda chave de primeiro nível dos arquivos
 * tem de cair num destes casos:
 *   1. é o nome de uma coluna da tabela (lido do banco gerado, via PRAGMA);
 *   2. tem uma transformação conhecida no seeder (`chavesTransformadas` no registro);
 *   3. é ignorada de propósito, com o motivo escrito (`chavesIgnoradas` no registro);
 *   4. vai para a coluna `data` da tabela (as sobras).
 *
 * As sobras são conferidas no banco: cada uma tem de estar em `<tabela>.data`
 * com o mesmo valor do JSON. E a lista de sobras de cada tabela fica fixada em
 * `SOBRAS_CONHECIDAS`, para que uma chave nova (do upstream, por exemplo) seja
 * notada: o teste falha e quem a trouxe decide se ela ganha coluna ou fica em
 * `data`. Ganha coluna o campo que aparece em quase todos os registros ou que
 * serve de filtro; o resto fica em `data`.
 *
 * O teste não verifica que o seeder de fato lê uma chave com nome de coluna; só
 * que ela tem para onde ir. `page`/`pagina` valem para todas as pastas: os dois
 * seeders as levam ao `indice_remissivo` (`registerIndiceRemissivo`).
 *
 * Tabelas com `dataPropria` (poderes, itens, regras) montam o `data` no próprio
 * seeder; para elas só vale a regra geral de que toda sobra vai para `data`.
 */

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, "../../src/json")
const DB_PATH = process.env.TORMENTA20_DB_PATH ?? join(__dirname, "../../db/tormenta20.sqlite3")

/** Chaves que valem para qualquer pasta. */
const TRANSFORMADAS_EM_TODAS: Record<string, string> = {
  page: "vai para indice_remissivo.pagina (registerIndiceRemissivo)",
  pagina: "vai para indice_remissivo.pagina (registerIndiceRemissivo)",
}

interface Fonte {
  /** Pasta sob src/json. */
  pasta: string
  /** O seeder desce nas subpastas. */
  recursiva: boolean
  tabela: string
  /** O seeder monta o próprio `data` (função `leftovers`). */
  dataPropria: boolean
  /** Chave → para onde o seeder a leva. */
  transformadas: Readonly<Record<string, string>>
  /** Chave → por que ela não é guardada. */
  ignoradas: Readonly<Record<string, string>>
}

/** livros é metadado (fora do registro) e não tem `data`, mas um seeder o lê de src/json/livros. */
const FONTES: Fonte[] = [
  ...REGISTRO.map((e) => ({
    pasta: e.pasta, recursiva: e.recursiva, tabela: e.tabela, dataPropria: e.dataPropria,
    transformadas: e.chavesTransformadas, ignoradas: e.chavesIgnoradas,
  })),
  { pasta: "livros", recursiva: false, tabela: "livros", dataPropria: false, transformadas: {}, ignoradas: {} },
]

/**
 * Tabela → chaves do JSON que hoje vão para `data`. São campos raros (de 1 a
 * 3 registros cada). Uma chave nova faz o teste falhar: dê a ela uma coluna
 * (e uma entrada em `chavesTransformadas`, se o nome mudar) ou acrescente-a aqui.
 */
const SOBRAS_CONHECIDAS: Record<string, string[]> = {
  divindades: ["preferred_weapon_note", "devotees_note"],
  magias: [
    "area", "condition", "extra_details",
    // conjurar_mortos_vivos.json; grafia errada de "statistic_details", mantida como está no JSON.
    "statistc_details",
  ],
  materiais_especiais: ["bonus_geral", "penalidade_geral", "imunes_efeito_chance_falha", "restricoes"],
  melhorias: ["aviso", "escolha_na_aplicacao", "preco_adicional", "ritual_mudanca"],
  ameacas: ["resistencia_a_veneno", "reducoes", "resistencia_a_magia_divina", "variantes_ezzayn_especiais"],
  armas_magicas_especificas: ["efeito", "categoria"],
  armaduras_magicas_especificas: ["efeito", "categoria"],
  artefatos: ["efeito", "categoria", "preco"],
}

function arquivosJson(dir: string, recursiva: boolean): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) {
      if (recursiva) out.push(...arquivosJson(full, true))
    } else if (entry.endsWith(".json")) out.push(full)
  }
  return out
}

/** Registros que o seeder importa (id não vazio), com o arquivo de origem. */
function registrosDaFonte(fonte: Fonte): Array<{ arquivo: string; json: Record<string, unknown> }> {
  return arquivosJson(join(ROOT, fonte.pasta), fonte.recursiva).flatMap((file) => {
    const json = JSON.parse(readFileSync(file, "utf-8")) as Record<string, unknown>
    return typeof json.id === "string" && json.id !== "" ? [{ arquivo: relative(ROOT, file), json }] : []
  })
}

const db = new Database(DB_PATH, { readonly: true, fileMustExist: true })

function colunasPorTabela(): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>()
  for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>) {
    const colunas = db.prepare(`PRAGMA table_info(${name})`).all() as Array<{ name: string }>
    out.set(name, new Set(colunas.map((c) => c.name)))
  }
  return out
}

describe("cobertura de chaves pelos seeders", () => {
  const colunas = colunasPorTabela()

  /** Chaves sem coluna, sem transformação e sem motivo para ignorar: chave → arquivos. */
  const sobras = (fonte: Fonte): Map<string, string[]> => {
    const cols = colunas.get(fonte.tabela)!
    const conhecidas = new Set([
      ...cols,
      ...Object.keys(TRANSFORMADAS_EM_TODAS),
      ...Object.keys(fonte.transformadas),
      ...Object.keys(fonte.ignoradas),
    ])
    const out = new Map<string, string[]>()
    for (const { arquivo, json } of registrosDaFonte(fonte)) {
      for (const chave of Object.keys(json)) {
        if (!conhecidas.has(chave)) out.set(chave, [...(out.get(chave) ?? []), arquivo])
      }
    }
    return out
  }

  it("toda tabela das fontes existe no banco e tem colunas", () => {
    for (const fonte of FONTES) expect(colunas.get(fonte.tabela)?.size, fonte.tabela).toBeGreaterThan(0)
  })

  it("toda tabela do registro tem a coluna data", () => {
    for (const { tabela } of REGISTRO) expect(colunas.get(tabela)!.has("data"), tabela).toBe(true)
  })

  it("as sobras conhecidas só citam tabelas do registro sem dataPropria", () => {
    const tabelas = new Set(REGISTRO.filter((e) => !e.dataPropria).map((e) => e.tabela))
    expect(Object.keys(SOBRAS_CONHECIDAS).filter((t) => !tabelas.has(t))).toEqual([])
  })

  for (const fonte of FONTES) {
    if (fonte.dataPropria) continue
    const temData = fonte.tabela !== "livros"

    it(`${fonte.pasta} → ${fonte.tabela}: as sobras são as conhecidas`, () => {
      const atuais = Object.fromEntries([...sobras(fonte)].map(([k, files]) => [k, files.slice(0, 3)]))
      const esperadas = new Set(temData ? SOBRAS_CONHECIDAS[fonte.tabela] ?? [] : [])
      const novas = Object.fromEntries(Object.entries(atuais).filter(([k]) => !esperadas.has(k)))
      expect(novas, "chave nova sem coluna: dê a ela uma coluna ou acrescente-a a SOBRAS_CONHECIDAS").toEqual({})
      const velhas = [...esperadas].filter((k) => !(k in atuais))
      expect(velhas, "chave de SOBRAS_CONHECIDAS que já tem destino ou sumiu do JSON; tire-a da lista").toEqual([])
    })

    if (!temData) continue
    it(`${fonte.pasta} → ${fonte.tabela}: toda sobra está em data, com o mesmo valor`, () => {
      const chaves = [...sobras(fonte).keys()]
      const stmt = db.prepare(`SELECT data FROM ${fonte.tabela} WHERE id = ?`)
      for (const { arquivo, json } of registrosDaFonte(fonte)) {
        const row = stmt.get(json.id) as { data: string | null } | undefined
        expect(row, `${arquivo} sem linha no banco`).toBeDefined()
        const data = JSON.parse(row!.data ?? "{}") as Record<string, unknown>
        const esperado = Object.fromEntries(chaves.filter((k) => k in json).map((k) => [k, json[k]]))
        expect(data, arquivo).toEqual(esperado)
      }
    })
  }

  it("as chaves transformadas e ignoradas ainda aparecem no JSON", () => {
    for (const fonte of FONTES) {
      const presentes = new Set(registrosDaFonte(fonte).flatMap(({ json }) => Object.keys(json)))
      for (const chave of [...Object.keys(fonte.transformadas), ...Object.keys(fonte.ignoradas)]) {
        expect(presentes.has(chave), `${fonte.pasta}.${chave} não aparece em nenhum arquivo; tire-a do registro`).toBe(true)
      }
    }
  })
})
