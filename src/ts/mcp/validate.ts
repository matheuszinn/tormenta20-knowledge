/**
 * Argument validation for the MCP tool layer (SPEC §7 "não permitir que o
 * cliente forneça SQL, nomes arbitrários de tabela ou caminhos de arquivos").
 *
 * Every tool accepts only the fields in its JSON Schema, and every enum is
 * checked here again — the pure dispatcher (`callTool`) is used by the Etapa 6
 * evaluation harness and by embedded hosts without the MCP SDK's schema layer,
 * so it must not rely on the transport having validated anything.
 *
 * All messages are PT-BR, actionable and stack-trace free.
 *
 * This module must not import `@modelcontextprotocol/*`.
 */

import type { CharacterClass, CharacterProfile, EntityType, RuleEntityType } from "../knowledge/index.js"
import { TIPOS_COM_TABELA } from "../registro.js"

/**
 * The `EntityType` values the base can actually return: one per table of the
 * registry (`src/schema/tabelas.json`), in its order. `npc` is a reserved
 * placeholder (NPC stat blocks are `criatura`) with no table, so it is rejected.
 */
export const USABLE_ENTITY_TYPES: readonly EntityType[] = TIPOS_COM_TABELA

const USABLE_ENTITY_TYPE_SET: ReadonlySet<string> = new Set(USABLE_ENTITY_TYPES)

/** The subset `search_rules` covers (SPEC §11/Etapa 3). */
export const RULE_ENTITY_TYPES = Object.freeze(["regra", "tabela", "pericia"] as const)

const RULE_ENTITY_TYPE_SET: ReadonlySet<string> = new Set(RULE_ENTITY_TYPES)

/** Operations accepted by `search_effects` (`"any"` is the default). */
export const EFFECT_OPERATIONS = Object.freeze(["bonus", "penalty", "any"] as const)

const EFFECT_OPERATION_SET: ReadonlySet<string> = new Set(EFFECT_OPERATIONS)

/**
 * A client error: bad argument or unsupported value.
 *
 * `callTool` turns it into an `isError` result with the PT-BR `message` and an
 * optional actionable `hint`; nothing else about it reaches the client.
 */
export class InvalidInputError extends Error {
  readonly hint?: string

  constructor(message: string, hint?: string) {
    super(message)
    this.name = "InvalidInputError"
    this.hint = hint
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/** Human-readable list used in hints, e.g. `"arma, armadura, escudo, …"`. */
function joinList(values: readonly string[]): string {
  return values.join(", ")
}

// ── Scalars ───────────────────────────────────────────────────────────────────

/** Required, non-empty free-text query. */
export function requireQuery(value: unknown, field = "query"): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new InvalidInputError(
      `"${field}" é obrigatório e não pode ser vazio ou conter apenas espaços.`,
      "Envie um termo de busca em texto livre, por exemplo \"intimidação\"."
    )
  }
  return value
}

/** Required, non-empty identifier. */
export function requireId(value: unknown, field = "id"): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new InvalidInputError(
      `"${field}" é obrigatório e não pode ser vazio ou conter apenas espaços.`,
      "Envie o identificador estável da entidade, por exemplo \"adaga\"."
    )
  }
  return value
}

/** Optional non-empty string (`target`, for instance). */
export function optionalText(value: unknown, field: string): string | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new InvalidInputError(
      `"${field}" precisa ser um texto não vazio quando informado.`,
      `Omita "${field}" para não filtrar por ele.`
    )
  }
  return value
}

/**
 * Optional integer ≥ 0. Values above the library cap (50) are accepted here and
 * silently capped by `Knowledge.*`, exactly like the in-process API.
 */
export function optionalLimit(value: unknown, field = "limit"): number | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new InvalidInputError(
      `"${field}" precisa ser um número inteiro maior ou igual a zero.`,
      "Use um inteiro entre 1 e 50; acima de 50 a biblioteca limita em 50."
    )
  }
  return value
}

/** Optional integer ≥ 0: results to skip, for pagination. */
export function optionalOffset(value: unknown, field = "offset"): number | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new InvalidInputError(
      `"${field}" precisa ser um número inteiro maior ou igual a zero.`,
      "Use 0 para a primeira página e some o `limit` para a próxima (0, 50, 100…)."
    )
  }
  return value
}

/** Optional finite number (`minValue`, `maxValue`). */
export function optionalNumber(value: unknown, field: string): number | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new InvalidInputError(`"${field}" precisa ser um número finito.`)
  }
  return value
}

/** Optional boolean (`verbose`, `includeIndex`). */
export function optionalBoolean(value: unknown, field: string): boolean | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== "boolean") {
    throw new InvalidInputError(`"${field}" precisa ser booleano (true ou false).`)
  }
  return value
}

/** Optional free-form string lowercased and checked against an allow-list. */
export function optionalEnum<T extends string>(
  value: unknown,
  field: string,
  allowed: readonly T[]
): T | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== "string" || !allowed.includes(value as T)) {
    throw new InvalidInputError(
      `"${field}" aceita apenas: ${joinList(allowed)}.`,
      "Corrija o valor; valores fora da lista são recusados."
    )
  }
  return value as T
}

// ── Character ─────────────────────────────────────────────────────────────────

const CHARACTER_KEYS = ["raca", "divindade", "nivel", "classes"]
const CHARACTER_CLASS_KEYS = ["id", "nivel"]
const CHARACTER_HINT =
  'Exemplo: {"raca": "hynne", "divindade": "khalmyr", "nivel": 5, "classes": [{"id": "ladino", "nivel": 5}]}.'

function characterRecord(
  value: unknown,
  field: string,
  allowed: readonly string[]
): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new InvalidInputError(`"${field}" precisa ser um objeto.`, CHARACTER_HINT)
  }
  const extra = Object.keys(value).find((key) => !allowed.includes(key))
  if (extra !== undefined) {
    throw new InvalidInputError(
      `Campo desconhecido em "${field}": ${JSON.stringify(extra)}.`,
      `Campos aceitos: ${joinList(allowed)}.`
    )
  }
  return value
}

function characterId(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new InvalidInputError(`"${field}" precisa ser um identificador em texto.`, CHARACTER_HINT)
  }
  return value
}

function characterLevel(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 20) {
    throw new InvalidInputError(`"${field}" precisa ser um número inteiro entre 1 e 20.`, CHARACTER_HINT)
  }
  return value
}

/**
 * Validates the shape of `character` (`search_effects`). Whether the ids exist
 * in the base is checked by the library.
 */
export function optionalCharacter(value: unknown, field = "character"): CharacterProfile | undefined {
  if (value === undefined) return undefined
  const { raca, divindade, nivel, classes } = characterRecord(value, field, CHARACTER_KEYS)
  const character: CharacterProfile = {}
  if (raca !== undefined) character.raca = characterId(raca, `${field}.raca`)
  if (divindade !== undefined) character.divindade = characterId(divindade, `${field}.divindade`)
  if (nivel !== undefined) character.nivel = characterLevel(nivel, `${field}.nivel`)
  if (classes !== undefined) {
    if (!Array.isArray(classes)) {
      throw new InvalidInputError(`"${field}.classes" precisa ser uma lista de { id, nivel }.`, CHARACTER_HINT)
    }
    character.classes = classes.map((entry): CharacterClass => {
      const item = characterRecord(entry, `${field}.classes[]`, CHARACTER_CLASS_KEYS)
      return {
        id: characterId(item["id"], `${field}.classes[].id`),
        nivel: characterLevel(item["nivel"], `${field}.classes[].nivel`),
      }
    })
  }
  return character
}

// ── Lists of entity types ─────────────────────────────────────────────────────

function validateTypeList<T extends EntityType>(
  value: unknown,
  field: string,
  allowed: ReadonlySet<string>
): T[] | undefined {
  if (value === undefined || value === null) return undefined
  if (!Array.isArray(value)) {
    throw new InvalidInputError(
      `"${field}" precisa ser uma lista de tipos de entidade.`,
      `Valores aceitos: ${joinList([...allowed])}.`
    )
  }
  if (value.length === 0) {
    throw new InvalidInputError(
      `"${field}" não pode ser uma lista vazia.`,
      `Omita "${field}" para buscar em todos os tipos.`
    )
  }
  const types: T[] = []
  for (const entry of value) {
    if (typeof entry !== "string" || !allowed.has(entry)) {
      throw new InvalidInputError(
        `Tipo de entidade inválido em "${field}": ${JSON.stringify(entry)}.`,
        `Valores aceitos: ${joinList([...allowed])}.`
      )
    }
    if (!types.includes(entry as T)) types.push(entry as T)
  }
  return types
}

/** Validates `types` (any of the usable `EntityType` values). */
export function optionalEntityTypes(value: unknown, field = "types"): EntityType[] | undefined {
  return validateTypeList(value, field, USABLE_ENTITY_TYPE_SET)
}

/** Validates `types`/`entityTypes` restricted to what `search_rules` covers. */
export function optionalRuleTypes(value: unknown, field = "types"): RuleEntityType[] | undefined {
  return validateTypeList<RuleEntityType>(value, field, RULE_ENTITY_TYPE_SET)
}

// ── Lists of book ids ─────────────────────────────────────────────────────────

/**
 * Validates `bookIds`.
 *
 * Only the shape is checked here: the values are book registry ids
 * (`t20_eja`, `ameacas_de_arton`), never table or column names, and the
 * library resolves them as data filters — a bogus id simply matches nothing.
 */
export function optionalBookIds(value: unknown, field = "bookIds"): string[] | undefined {
  if (value === undefined || value === null) return undefined
  if (!Array.isArray(value)) {
    throw new InvalidInputError(
      `"${field}" precisa ser uma lista de identificadores de livro.`,
      'Exemplos: "t20_eja", "ameacas_de_arton".'
    )
  }
  if (value.length === 0) {
    throw new InvalidInputError(
      `"${field}" não pode ser uma lista vazia.`,
      `Omita "${field}" para não filtrar por livro.`
    )
  }
  const books: string[] = []
  for (const entry of value) {
    if (typeof entry !== "string" || entry.trim().length === 0) {
      throw new InvalidInputError(
        `Identificador de livro inválido em "${field}": ${JSON.stringify(entry)}.`,
        'Exemplos: "t20_eja", "ameacas_de_arton".'
      )
    }
    if (!books.includes(entry)) books.push(entry)
  }
  return books
}

// ── Argument object ───────────────────────────────────────────────────────────

/**
 * Normalises the `arguments` payload into a plain object.
 *
 * A non-object payload is treated as "no arguments": the required-field errors
 * that follow are far more useful to a client than a type error from the
 * dispatcher.
 */
export function asArgumentRecord(args: unknown): Record<string, unknown> {
  return isRecord(args) ? args : {}
}
