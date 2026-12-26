import { readFileSync } from "fs"
import { join } from "path"
import { findPackageRoot } from "./database.js"
import type { EntityType } from "./knowledge/types.js"

/**
 * Registro declarativo das tabelas de entidade (`src/schema/tabelas.json`).
 *
 * É a lista única que o seeder TS, `bin/build_db`, a camada knowledge e o
 * MCP/REST leem em vez de manter cada um a sua cópia: tabela → `EntityType`,
 * pasta de origem, aliases do interpretador, colunas de efeito e, para as
 * tabelas simples, as colunas com o valor padrão. Uma tabela nova vinda do
 * upstream é uma entrada aqui mais a tabela em `db/schema.sql` (e os modelos).
 *
 * O arquivo é lido em runtime (não importado) para que o Ruby leia o mesmo JSON;
 * por isso ele está em `files` no `package.json`.
 */

/** Como os seeders preenchem a tabela. */
export type ModoDeSeed = "simples" | "proprio"

/** Uma tabela de entidade do registro. */
export interface EntradaTabela {
  /** Nome em `db/schema.sql`. */
  readonly tabela: string
  /** `EntityType` público. */
  readonly tipo: EntityType
  /** Pasta de origem, relativa a `src/json`. */
  readonly pasta: string
  /** O seeder desce nas subpastas de `pasta`. */
  readonly recursiva: boolean
  /** Palavras normalizadas que o interpretador lê como este tipo. */
  readonly aliases: readonly string[]
  /** Colunas lidas por `search_effects`; vazio = sem payload de efeito. */
  readonly colunasDeEfeito: readonly string[]
  /**
   * `simples`: os dois seeders gravam as chaves de `colunas` (valor = padrão
   * quando o JSON omite). `proprio`: transformação própria em cada seeder.
   */
  readonly seed: ModoDeSeed
  /** Só nas tabelas `simples`: coluna → valor quando o JSON omite a chave. */
  readonly colunas?: Readonly<Record<string, unknown>>
  /** Chave do JSON → coluna para onde o seeder a leva (não vai para `data`). */
  readonly chavesTransformadas: Readonly<Record<string, string>>
  /** Chave do JSON → por que ela não é guardada (não vai para `data`). */
  readonly chavesIgnoradas: Readonly<Record<string, string>>
  /**
   * O seeder da tabela monta o próprio `data` (poderes, itens, regras). As
   * outras recebem as sobras do JSON na passada geral (`preencherSobras`).
   */
  readonly dataPropria: boolean
}

/** Caminho do registro dentro do pacote. */
export const REGISTRO_PATH = join(findPackageRoot(), "src", "schema", "tabelas.json")

function fail(message: string): never {
  throw new Error(`registro de tabelas (${REGISTRO_PATH}): ${message}`)
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return typeof value === "object" && value !== null && !Array.isArray(value) &&
    Object.values(value).every((v) => typeof v === "string")
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === "string")
}

/** Lê e confere a forma de cada entrada; erro claro em vez de `undefined` adiante. */
function carregar(): readonly EntradaTabela[] {
  const raw = JSON.parse(readFileSync(REGISTRO_PATH, "utf-8")) as { tabelas?: unknown }
  if (!Array.isArray(raw.tabelas)) fail("falta a lista `tabelas`")
  const vistas = new Set<string>()
  return Object.freeze(
    raw.tabelas.map((e: Record<string, unknown>, i: number) => {
      const onde = `tabelas[${i}]`
      for (const k of ["tabela", "tipo", "pasta"]) {
        if (typeof e[k] !== "string" || e[k] === "") fail(`${onde}.${k} precisa ser texto`)
      }
      if (vistas.has(e.tabela as string)) fail(`${onde}: tabela ${e.tabela} repetida`)
      vistas.add(e.tabela as string)
      if (typeof e.recursiva !== "boolean") fail(`${onde}.recursiva precisa ser booleano`)
      if (!isStringArray(e.aliases)) fail(`${onde}.aliases precisa ser lista de texto`)
      if (!isStringArray(e.colunasDeEfeito)) fail(`${onde}.colunasDeEfeito precisa ser lista de texto`)
      if (e.seed !== "simples" && e.seed !== "proprio") fail(`${onde}.seed precisa ser "simples" ou "proprio"`)
      const temColunas = e.colunas !== undefined
      if (e.seed === "simples" && (!temColunas || typeof e.colunas !== "object" || e.colunas === null || Array.isArray(e.colunas))) {
        fail(`${onde}: tabela simples precisa de \`colunas\``)
      }
      if (e.seed === "proprio" && temColunas) fail(`${onde}: \`colunas\` só vale para tabela simples`)
      for (const k of ["chavesTransformadas", "chavesIgnoradas"]) {
        if (e[k] !== undefined && !isStringRecord(e[k])) fail(`${onde}.${k} precisa ser objeto chave → texto`)
      }
      if (e.dataPropria !== undefined && typeof e.dataPropria !== "boolean") fail(`${onde}.dataPropria precisa ser booleano`)
      return Object.freeze({
        tabela: e.tabela as string,
        tipo: e.tipo as EntityType,
        pasta: e.pasta as string,
        recursiva: e.recursiva as boolean,
        aliases: Object.freeze([...(e.aliases as string[])]),
        colunasDeEfeito: Object.freeze([...(e.colunasDeEfeito as string[])]),
        seed: e.seed as ModoDeSeed,
        ...(temColunas ? { colunas: Object.freeze({ ...(e.colunas as Record<string, unknown>) }) } : {}),
        chavesTransformadas: Object.freeze({ ...((e.chavesTransformadas ?? {}) as Record<string, string>) }),
        chavesIgnoradas: Object.freeze({ ...((e.chavesIgnoradas ?? {}) as Record<string, string>) }),
        dataPropria: e.dataPropria === true,
      })
    }),
  )
}

/** Todas as tabelas de entidade, na ordem canônica. */
export const REGISTRO: readonly EntradaTabela[] = carregar()

/** Tabela → `EntityType`, na ordem do registro. */
export const TABELA_PARA_TIPO: Readonly<Record<string, EntityType>> = Object.freeze(
  Object.fromEntries(REGISTRO.map((e) => [e.tabela, e.tipo])),
)

/** As tabelas que os seeders preenchem pelas colunas declaradas. */
export const TABELAS_SIMPLES: readonly EntradaTabela[] = Object.freeze(REGISTRO.filter((e) => e.seed === "simples"))

/** Tabelas com payload de efeito (colunas de efeito não vazias), na ordem do registro. */
export const TABELAS_COM_EFEITO: readonly EntradaTabela[] = Object.freeze(
  REGISTRO.filter((e) => e.colunasDeEfeito.length > 0),
)

/**
 * `EntityType`s com payload de efeito, na ordem do registro. As descrições de
 * `search_effects` no MCP são geradas desta lista.
 */
export const EFFECT_ENTITY_TYPES: readonly EntityType[] = Object.freeze(TABELAS_COM_EFEITO.map((e) => e.tipo))

/** Todos os `EntityType`s com tabela, na ordem do registro (`npc` fica de fora: não tem tabela). */
export const TIPOS_COM_TABELA: readonly EntityType[] = Object.freeze(REGISTRO.map((e) => e.tipo))

/** Alias normalizado → `EntityType`, a partir de `aliases` de cada entrada. */
export const ALIAS_PARA_TIPO: Readonly<Record<string, EntityType>> = Object.freeze(
  Object.fromEntries(REGISTRO.flatMap((e) => e.aliases.map((alias) => [alias, e.tipo] as const))),
)
